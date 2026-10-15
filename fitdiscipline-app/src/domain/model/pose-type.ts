/**
 * PoseType — scope athlete dikunci ke 2 olahraga (BLUEPRINT-PWA.md §6.1).
 * Menambah olahraga = menambah enum value + PoseConfig di pose-config.ts.
 */
export enum PoseType {
  PUSH_UP = 'PUSH_UP',
  SIT_UP = 'SIT_UP',
}

export const ALL_POSE_TYPES: readonly PoseType[] = [PoseType.PUSH_UP, PoseType.SIT_UP];

export function isPoseType(value: unknown): value is PoseType {
  return typeof value === 'string' && (ALL_POSE_TYPES as readonly string[]).includes(value);
}
