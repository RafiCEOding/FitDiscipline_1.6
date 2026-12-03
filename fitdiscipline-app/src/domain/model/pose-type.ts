import { ALL_EXERCISE_IDS, isExerciseId, type ExerciseId } from './exercise-registry';

/**
 * PoseType kini menjadi alias ID olahraga dari Exercise Registry.
 * Menambah olahraga = menambah satu entri di exercise-registry.ts.
 * Nama lama dipertahankan agar data Dexie/API yang sudah ada tetap valid.
 */
export type PoseType = ExerciseId;

export const ALL_POSE_TYPES: readonly PoseType[] = ALL_EXERCISE_IDS;

export const isPoseType = isExerciseId;
