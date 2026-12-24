import { z } from "zod";

/**
 * `INTENT_OPERATION_UPDATED` on the wallet channel, published by the 1Click
 * bridge backend when something a client sees changes. The payload also holds
 * the phase, issue and settlement status at publication, but it is only a hint
 * to read `GET /v1/operations/:id` again: frames may repeat or arrive out of
 * order, so nothing else in it is used as state.
 */
const intentOperationEventSchema = z.object({
  operationId: z.string().uuid(),
});

/** The operation a frame is about; null when the payload is not readable. */
export function getIntentEventOperationId(payload: unknown): string | null {
  const result = intentOperationEventSchema.safeParse(payload);
  return result.success ? result.data.operationId : null;
}
