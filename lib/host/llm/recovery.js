/**
 * Recovery belongs to DSH's request boundary. Never replay a call that may
 * have produced a tool, user-visible text or another external effect.
 */
import { CONTEXT_WINDOW_EXCEEDED_CODE, IMAGE_OFFLOAD_REQUIRED_CODE, LlmError } from '@deepseek-ai/dsh-llm';

const LOOP = 'GROK_REASONING_LOOP';

export function thinkingLoop(event) {
  const triggers = event.type === 'response.doom_loop_check'
    ? event.doom_loop_check?.triggers : event.response?.doom_loop_check?.triggers;
  return Array.isArray(triggers) && triggers.slice(0, 32).some(label => {
    const match = typeof label === 'string' && /^tail_repetition:(\d{1,2})@thinking$/.exec(label);
    return match && Number(match[1]) <= 64;
  });
}

export function createLoopRecovery() {
  // The host passes the same abort signal for all attempts of a turn.
  const turns = new WeakMap();
  return {
    begin(options) {
      const { signal, sessionId, model } = options;
      if (options.provider !== 'grok' || !signal || !sessionId || signal.aborted || options.purpose !== undefined
        || (!options.toolHistory && !options.messages.some(message => message.source?.kind === 'system-prompt'))) return;
      const turn = turns.get(signal);
      if (turn) {
        if (turn.retry && turn.model === model && turn.sessionId === sessionId) {
          turn.retry = false;
          return { retry: true };
        }
        return;
      }
      return {
        detected() {
          if (signal.aborted || turns.has(signal)) return;
          turns.set(signal, { sessionId, model, pending: true });
          throw new LlmError('Grok detected repetitive reasoning before answering', LOOP);
        },
      };
    },
    async finish({ signal, config, reason, agent }, next) {
      const turn = turns.get(signal);
      if (!turn?.pending || signal.aborted || config.provider !== 'grok' || config.model !== turn.model
        || agent?.session?.id !== turn.sessionId || reason.kind !== 'error' || reason.failure?.code !== LOOP) return next();
      turn.pending = false;
      turn.retry = true;
      return { kind: 'retry' };
    },
  };
}

/** Apply only compaction hints documented for this model and backed by the request history. */
export function compactionHeaders(model, messages) {
  const compacted = messages.some(message => message.source?.kind === 'compact-checkpoint');
  const remaining = model.compactionsRemaining;
  // This is a provider hint only. It never changes the DSH compaction policy.
  const at = model.compactionAtTokens ?? (model.compactionPercent
    ? Math.floor(model.contextWindow * model.compactionPercent / 100) : undefined);
  return {
    ...(remaining === undefined ? {} : {
      'x-compactions-remaining': String(remaining === true ? Number(!compacted) : remaining),
    }),
    ...(!compacted && at ? { 'x-compaction-at': String(at) } : {}),
  };
}

export function offloadError(count) {
  return new LlmError('Grok request exceeds its image payload budget', IMAGE_OFFLOAD_REQUIRED_CODE, {
    offloadImages: count,
  });
}

/**
 * Exact UTF-8 size, including JSON escaping and inline base64. Probe smaller
 * projections without making a network request or changing durable history.
 */
export async function fitImageBudget(encoded, budget, messages, serialize) {
  if (!budget || Buffer.byteLength(encoded) <= budget) return;
  const images = messages.flatMap(message => message.content.filter(block =>
    block.type === 'image' && block.offloaded !== true));
  if (images.length) {
    const fits = async count => {
      let remaining = count;
      const projected = messages.map(message => ({
        ...message, content: message.content.map(block => {
          if (block.type !== 'image' || block.offloaded || remaining === 0) return block;
          remaining -= 1;
          return { ...block, offloaded: true };
        }),
      }));
      return Buffer.byteLength(await serialize(projected)) <= budget;
    };
    if (await fits(images.length)) {
      let low = 1;
      let high = images.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (await fits(mid)) high = mid;
        else low = mid + 1;
      }
      throw offloadError(low);
    }
  }
  // Do not retire images when even the text-only request exceeds the limit.
  throw new LlmError('Grok request exceeds the model byte limit', CONTEXT_WINDOW_EXCEEDED_CODE);
}
