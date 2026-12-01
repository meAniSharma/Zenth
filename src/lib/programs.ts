import { SupabaseClient } from '@supabase/supabase-js'

export type ProgramExerciseRow = {
  id: string
  day_label: string
  order_index: number
  target_sets: number
  target_reps: string
  exercise: {
    id: string
    name: string
    muscle_group: string
    equipment: string
  } | null
}

export type ProgramRow = {
  id: string
  name: string
  description: string | null
  days_per_week: number
  is_active: boolean
  created_at: string
  program_exercises: ProgramExerciseRow[]
}

/**
 * Creates a workout row and pre-populates workout_exercises from a program day.
 * Returns the new workout ID or null on failure.
 */
export async function startWorkoutFromProgramDay(
  supabase: SupabaseClient,
  userId: string,
  workoutName: string,
  dayExercises: ProgramExerciseRow[]
): Promise<string | null> {
  const { data: workout, error } = await supabase
    .from('workouts')
    .insert({ user_id: userId, name: workoutName })
    .select('id')
    .single()

  if (error || !workout) return null

  const validExercises = dayExercises
    .filter((pe) => pe.exercise?.id)
    .sort((a, b) => a.order_index - b.order_index)

  if (validExercises.length > 0) {
    const rows = validExercises.map((pe, idx) => ({
      workout_id: workout.id,
      exercise_id: pe.exercise!.id,
      order_index: idx,
    }))
    await supabase.from('workout_exercises').insert(rows)
  }

  return workout.id
}
