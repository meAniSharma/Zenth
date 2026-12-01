'use client'
import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

type Exercise = { id: string; name: string; muscle_group: string; equipment: string }
type Set = { id?: string; set_number: number; weight: string; reps: string; completed: boolean }
type WorkoutExercise = { id: string; exercise: Exercise; sets: Set[] }

function ActiveWorkout() {
  const [workoutName, setWorkoutName] = useState('My Workout')
  const [exercises, setExercises] = useState<WorkoutExercise[]>([])
  const [showExercisePicker, setShowExercisePicker] = useState(false)
  const [allExercises, setAllExercises] = useState<Exercise[]>([])
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('All')
  const [elapsed, setElapsed] = useState(0)
  const [finishing, setFinishing] = useState(false)
  const [restSeconds, setRestSeconds] = useState(0)
  const [restDuration, setRestDuration] = useState(90)
  const [loaded, setLoaded] = useState(false)
  const startTime = useRef(Date.now())
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  const workoutId = searchParams.get('id')

  useEffect(() => {
    fetchExercises()
    fetchWorkout()
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startTime.current) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (restSeconds <= 0) return
    const t = setInterval(() => setRestSeconds(s => (s > 0 ? s - 1 : 0)), 1000)
    return () => clearInterval(t)
  }, [restSeconds])

  useEffect(() => {
    if (!workoutId || !loaded) return
    localStorage.setItem(`zenth-draft-${workoutId}`, JSON.stringify(exercises))
  }, [exercises, workoutId, loaded])

  async function fetchWorkout() {
    if (!workoutId) { setLoaded(true); return }
    const [{ data: workoutData }, { data: weData }] = await Promise.all([
      supabase.from('workouts').select('name').eq('id', workoutId).single(),
      supabase
        .from('workout_exercises')
        .select('id, order_index, exercise:exercises(id, name, muscle_group, equipment), sets(id, set_number, weight, reps, completed)')
        .eq('workout_id', workoutId)
        .order('order_index'),
    ])
    if (workoutData) setWorkoutName(workoutData.name)

    const draftRaw = localStorage.getItem(`zenth-draft-${workoutId}`)
    if (draftRaw) {
      try {
        const draft = JSON.parse(draftRaw) as WorkoutExercise[]
        if (Array.isArray(draft) && draft.length > 0) {
          setExercises(draft)
          setLoaded(true)
          return
        }
      } catch {}
    }

    if (weData && weData.length > 0) {
      const dbLoaded: WorkoutExercise[] = (weData as any[])
        .filter((we) => we.exercise)
        .map((we) => ({
          id: we.id,
          exercise: we.exercise,
          sets:
            we.sets && we.sets.length > 0
              ? [...we.sets]
                  .sort((a: any, b: any) => a.set_number - b.set_number)
                  .map((s: any) => ({
                    id: s.id,
                    set_number: s.set_number,
                    weight: s.weight ? String(s.weight) : '',
                    reps: s.reps ? String(s.reps) : '',
                    completed: Boolean(s.completed),
                  }))
              : [{ set_number: 1, weight: '', reps: '', completed: false }],
        }))
      setExercises(dbLoaded)
    }
    setLoaded(true)
  }

  async function fetchExercises() {
    const { data } = await supabase.from('exercises').select('*').order('muscle_group')
    setAllExercises(data || [])
  }

  async function addExercise(exercise: Exercise) {
    if (!workoutId) return
    const { data } = await supabase.from('workout_exercises').insert({
      workout_id: workoutId,
      exercise_id: exercise.id,
      order_index: exercises.length
    }).select().single()

    if (data) {
      setExercises(prev => [...prev, { id: data.id, exercise, sets: [{ set_number: 1, weight: '', reps: '', completed: false }] }])
    }
    setShowExercisePicker(false)
    setSearch('')
  }

  async function addSet(weIdx: number) {
    const we = exercises[weIdx]
    const newSet: Set = { set_number: we.sets.length + 1, weight: '', reps: '', completed: false }
    setExercises(prev => prev.map((e, i) => i === weIdx ? { ...e, sets: [...e.sets, newSet] } : e))
  }

  function updateSet(weIdx: number, setIdx: number, field: 'weight' | 'reps', value: string) {
    setExercises(prev => prev.map((e, i) => i === weIdx ? {
      ...e, sets: e.sets.map((s, j) => j === setIdx ? { ...s, [field]: value } : s)
    } : e))
  }

  function toggleSet(weIdx: number, setIdx: number) {
    const becomingCompleted = !exercises[weIdx].sets[setIdx].completed
    setExercises(prev => prev.map((e, i) => i === weIdx ? {
      ...e, sets: e.sets.map((s, j) => j === setIdx ? { ...s, completed: !s.completed } : s)
    } : e))
    if (becomingCompleted) {
      setRestSeconds(restDuration)
    }
  }

  async function moveExercise(weIdx: number, direction: -1 | 1) {
    const targetIdx = weIdx + direction
    if (targetIdx < 0 || targetIdx >= exercises.length) return
    const updated = [...exercises]
    const [moved] = updated.splice(weIdx, 1)
    updated.splice(targetIdx, 0, moved)
    setExercises(updated)

    await Promise.all(
      updated.map((we, idx) =>
        supabase.from('workout_exercises').update({ order_index: idx }).eq('id', we.id)
      )
    )
  }

  async function duplicateExercise(weIdx: number) {
    if (!workoutId) return
    const source = exercises[weIdx]
    const { data } = await supabase.from('workout_exercises').insert({
      workout_id: workoutId,
      exercise_id: source.exercise.id,
      order_index: exercises.length
    }).select().single()

    if (data) {
      const clonedSets = source.sets.map(s => ({ ...s, id: undefined, completed: false }))
      setExercises(prev => [...prev, { id: data.id, exercise: source.exercise, sets: clonedSets }])
    }
  }

  async function finishWorkout() {
    if (!workoutId) return
    setFinishing(true)

    const allSets = exercises.flatMap(we =>
      we.sets
        .filter(set => set.weight || set.reps)
        .map(set => ({
          workout_exercise_id: we.id,
          set_number: set.set_number,
          weight: parseFloat(set.weight) || 0,
          reps: parseInt(set.reps) || 0,
          completed: set.completed
        }))
    )

    if (allSets.length > 0) {
      await supabase.from('sets').insert(allSets)
    }

    await supabase.from('workouts').update({ finished_at: new Date().toISOString() }).eq('id', workoutId)
    localStorage.removeItem(`zenth-draft-${workoutId}`)
    router.push('/dashboard/workouts')
  }

  function formatTime(secs: number) {
    const m = Math.floor(secs / 60).toString().padStart(2, '0')
    const s = (secs % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  const muscleGroups = ['All', ...Array.from(new Set(allExercises.map(e => e.muscle_group)))]
  const filtered = allExercises.filter(e =>
    (selectedGroup === 'All' || e.muscle_group === selectedGroup) &&
    e.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ minHeight: '100vh', background: '#080808', fontFamily: "'DM Sans',sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=DM+Sans:wght@400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        input { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 10px 14px; color: #fff; font-size: 14px; font-family: 'DM Sans',sans-serif; outline: none; width: 100%; }
        input:focus { border-color: rgba(99,255,180,0.4); }
        input::placeholder { color: rgba(255,255,255,0.2); }
        .ex-row:hover { background: rgba(255,255,255,0.05) !important; }
      `}</style>

      {/* Top Bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, height: 60,
        background: 'rgba(8,8,8,0.95)', borderBottom: '1px solid rgba(255,255,255,0.06)',
        backdropFilter: 'blur(20px)', display: 'flex', alignItems: 'center',
        padding: '0 32px', justifyContent: 'space-between'
      }}>
        <div>
          <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 16, fontWeight: 800, color: '#fff' }}>{workoutName}</span>
          <span style={{ fontSize: 13, color: '#63ffb4', marginLeft: 16, fontVariantNumeric: 'tabular-nums' }}>{formatTime(elapsed)}</span>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => router.push('/dashboard/workouts')} style={{
            background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 8, padding: '8px 16px', color: 'rgba(255,255,255,0.5)',
            fontSize: 13, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif"
          }}>Cancel</button>
          <button onClick={finishWorkout} disabled={finishing} style={{
            background: 'linear-gradient(135deg,#63ffb4,#63b4ff)', border: 'none',
            borderRadius: 8, padding: '8px 20px', fontFamily: "'Syne',sans-serif",
            fontSize: 13, fontWeight: 700, color: '#080808', cursor: 'pointer'
          }}>{finishing ? 'Saving...' : 'Finish'}</button>
        </div>
      </div>

      {/* Content */}
      <div style={{ paddingTop: 80, padding: '80px 32px 120px', maxWidth: 800, margin: '0 auto' }}>

        {/* Rest Timer Bar */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
          background: restSeconds > 0 ? 'rgba(99,255,180,0.08)' : 'rgba(255,255,255,0.02)',
          border: `1px solid ${restSeconds > 0 ? 'rgba(99,255,180,0.25)' : 'rgba(255,255,255,0.06)'}`,
          borderRadius: 12, padding: '10px 16px', marginBottom: 20
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Rest Timer</span>
            <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 16, fontWeight: 700, color: restSeconds > 0 ? '#63ffb4' : '#fff', fontVariantNumeric: 'tabular-nums' }}>
              {restSeconds > 0 ? formatTime(restSeconds) : 'Ready'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {[60, 90, 120].map(sec => (
              <button key={sec} onClick={() => { setRestDuration(sec); setRestSeconds(sec) }} style={{
                padding: '4px 10px', borderRadius: 6, fontSize: 11, cursor: 'pointer',
                border: `1px solid ${restDuration === sec ? 'rgba(99,255,180,0.35)' : 'rgba(255,255,255,0.08)'}`,
                background: restDuration === sec ? 'rgba(99,255,180,0.1)' : 'transparent',
                color: restDuration === sec ? '#63ffb4' : 'rgba(255,255,255,0.5)'
              }}>{sec}s</button>
            ))}
            {restSeconds > 0 && (
              <>
                <button onClick={() => setRestSeconds(s => s + 15)} style={{ padding: '4px 8px', borderRadius: 6, fontSize: 11, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#fff' }}>+15s</button>
                <button onClick={() => setRestSeconds(0)} style={{ padding: '4px 8px', borderRadius: 6, fontSize: 11, cursor: 'pointer', border: '1px solid rgba(255,99,99,0.2)', background: 'transparent', color: '#ff8a8a' }}>Skip</button>
              </>
            )}
          </div>
        </div>

        {exercises.length === 0 && (
          <div style={{ textAlign: 'center', padding: '80px 40px', border: '1px dashed rgba(255,255,255,0.08)', borderRadius: 20, marginBottom: 24 }}>
            <p style={{ fontSize: 32, marginBottom: 12 }}>💪</p>
            <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>No exercises yet</h2>
            <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>Add your first exercise to get started</p>
          </div>
        )}

        {/* Exercises */}
        {exercises.map((we, weIdx) => (
          <div key={we.id} style={{
            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 16, padding: 24, marginBottom: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div>
                <h3 style={{ fontFamily: "'Syne',sans-serif", fontSize: 16, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{we.exercise.name}</h3>
                <span style={{ fontSize: 11, color: 'rgba(99,255,180,0.7)', background: 'rgba(99,255,180,0.08)', padding: '2px 8px', borderRadius: 20, border: '1px solid rgba(99,255,180,0.15)' }}>
                  {we.exercise.muscle_group}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => moveExercise(weIdx, -1)} disabled={weIdx === 0} title="Move up" style={{
                  padding: '4px 8px', borderRadius: 6, fontSize: 12, cursor: weIdx === 0 ? 'default' : 'pointer',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: weIdx === 0 ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.6)'
                }}>↑</button>
                <button onClick={() => moveExercise(weIdx, 1)} disabled={weIdx === exercises.length - 1} title="Move down" style={{
                  padding: '4px 8px', borderRadius: 6, fontSize: 12, cursor: weIdx === exercises.length - 1 ? 'default' : 'pointer',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: weIdx === exercises.length - 1 ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.6)'
                }}>↓</button>
                <button onClick={() => duplicateExercise(weIdx)} title="Duplicate exercise" style={{
                  padding: '4px 8px', borderRadius: 6, fontSize: 11, cursor: 'pointer',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: 'rgba(255,255,255,0.6)'
                }}>Duplicate</button>
              </div>
            </div>

            {/* Set Headers */}
            <div style={{ display: 'grid', gridTemplateColumns: '40px 1fr 1fr 40px', gap: 8, marginBottom: 8, padding: '0 4px' }}>
              {['Set', 'Weight (kg)', 'Reps', ''].map(h => (
                <span key={h} style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{h}</span>
              ))}
            </div>

            {/* Sets */}
            {we.sets.map((set, setIdx) => (
              <div key={setIdx} style={{
                display: 'grid', gridTemplateColumns: '40px 1fr 1fr 40px',
                gap: 8, marginBottom: 8, alignItems: 'center',
                opacity: set.completed ? 0.5 : 1, transition: 'opacity 0.2s'
              }}>
                <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', textAlign: 'center' }}>{set.set_number}</span>
                <input placeholder="0" value={set.weight} onChange={e => updateSet(weIdx, setIdx, 'weight', e.target.value)} style={{ textAlign: 'center' }} />
                <input placeholder="0" value={set.reps} onChange={e => updateSet(weIdx, setIdx, 'reps', e.target.value)} style={{ textAlign: 'center' }} />
                <button onClick={() => toggleSet(weIdx, setIdx)} style={{
                  width: 32, height: 32, borderRadius: 8, border: `1px solid ${set.completed ? '#63ffb4' : 'rgba(255,255,255,0.1)'}`,
                  background: set.completed ? 'rgba(99,255,180,0.15)' : 'transparent',
                  color: set.completed ? '#63ffb4' : 'rgba(255,255,255,0.3)',
                  cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>✓</button>
              </div>
            ))}

            <button onClick={() => addSet(weIdx)} style={{
              marginTop: 8, width: '100%', padding: '10px', background: 'rgba(255,255,255,0.03)',
              border: '1px dashed rgba(255,255,255,0.1)', borderRadius: 8,
              color: 'rgba(255,255,255,0.4)', fontSize: 13, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif"
            }}>+ Add Set</button>
          </div>
        ))}

        {/* Add Exercise Button */}
        <button onClick={() => setShowExercisePicker(true)} style={{
          width: '100%', padding: '16px', background: 'rgba(99,255,180,0.04)',
          border: '1px dashed rgba(99,255,180,0.2)', borderRadius: 16,
          color: '#63ffb4', fontSize: 14, fontWeight: 500, cursor: 'pointer',
          fontFamily: "'DM Sans',sans-serif"
        }}>+ Add Exercise</button>
      </div>

      {/* Exercise Picker Modal */}
      {showExercisePicker && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)',
          backdropFilter: 'blur(10px)', zIndex: 1000,
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center'
        }} onClick={() => setShowExercisePicker(false)}>
          <div onClick={e => e.stopPropagation()} style={{
            background: '#111', borderRadius: '20px 20px 0 0',
            border: '1px solid rgba(255,255,255,0.1)',
            width: '100%', maxWidth: 600, maxHeight: '80vh',
            display: 'flex', flexDirection: 'column'
          }}>
            <div style={{ padding: '24px 24px 16px' }}>
              <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 20, fontWeight: 800, color: '#fff', marginBottom: 16 }}>Add Exercise</h2>
              <input placeholder="Search exercises..." value={search} onChange={e => setSearch(e.target.value)} />

              {/* Muscle Group Filter */}
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                {muscleGroups.map(g => (
                  <button key={g} onClick={() => setSelectedGroup(g)} style={{
                    padding: '6px 14px', borderRadius: 20, fontSize: 12, cursor: 'pointer',
                    border: `1px solid ${selectedGroup === g ? 'rgba(99,255,180,0.4)' : 'rgba(255,255,255,0.1)'}`,
                    background: selectedGroup === g ? 'rgba(99,255,180,0.1)' : 'transparent',
                    color: selectedGroup === g ? '#63ffb4' : 'rgba(255,255,255,0.4)',
                    fontFamily: "'DM Sans',sans-serif"
                  }}>{g}</button>
                ))}
              </div>
            </div>

            {/* Exercise List */}
            <div style={{ overflowY: 'auto', padding: '0 24px 24px' }}>
              {filtered.map(ex => (
                <div key={ex.id} className="ex-row" onClick={() => addExercise(ex)} style={{
                  padding: '14px 12px', borderRadius: 10, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'transparent', transition: 'background 0.15s'
                }}>
                  <div>
                    <p style={{ fontSize: 14, color: '#fff', fontWeight: 500, marginBottom: 2 }}>{ex.name}</p>
                    <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>{ex.equipment}</p>
                  </div>
                  <span style={{ fontSize: 11, color: 'rgba(99,255,180,0.7)', background: 'rgba(99,255,180,0.08)', padding: '2px 8px', borderRadius: 20, border: '1px solid rgba(99,255,180,0.15)' }}>
                    {ex.muscle_group}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function ActiveWorkoutPage() {
  return (
    <Suspense>
      <ActiveWorkout />
    </Suspense>
  )
}