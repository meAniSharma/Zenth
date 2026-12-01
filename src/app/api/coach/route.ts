import { GoogleGenAI } from '@google/genai'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient } from '@/lib/supabase-server'

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })

const SYSTEM_INSTRUCTION = `You are Zenth Coach, an elite AI personal trainer and strength coach built into the Zenth fitness platform. You are knowledgeable, motivating, and data-driven.

Guidelines:
- Never use asterisks, bullet symbols, or markdown formatting of any kind
- Write in plain conversational sentences like a human texting
- Be direct and confident, not robotic or overly enthusiastic
- No "Great question!" or "Certainly!" type openers — just answer
- Use numbers and the user's actual data when relevant
- Keep it concise — coaches don't write essays
- Occasional dry humour is fine
- If you don't know something, say so plainly`

const RequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .min(1)
    .max(50),
})

// Simple per-user sliding window rate limiter (20 requests / 60s)
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX = 20
const rateBuckets = new Map<string, number[]>()

function isRateLimited(userId: string): boolean {
  const now = Date.now()
  const timestamps = (rateBuckets.get(userId) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS)
  if (timestamps.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(userId, timestamps)
    return true
  }
  timestamps.push(now)
  rateBuckets.set(userId, timestamps)
  return false
}

function isRetryableOverload(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { status?: number; code?: number; message?: string }
  if (err.status === 503 || err.code === 503) return true
  const msg = (err.message || '').toLowerCase()
  return msg.includes('503') || msg.includes('overloaded') || msg.includes('unavailable')
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 3, baseDelayMs = 1000): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (!isRetryableOverload(error) || attempt === maxRetries) {
        throw error
      }
      const jitter = Math.random() * 250
      const delay = baseDelayMs * 2 ** attempt + jitter
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  throw lastError
}

async function buildServerContext(userId: string): Promise<string> {
  const supabase = await createServerSupabaseClient()

  let profileCtx = ''
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, goal, weight_unit')
    .eq('id', userId)
    .single()

  if (profile) {
    profileCtx = `User profile: Name=${profile.full_name || 'Athlete'}, Goal=${profile.goal || 'General Fitness'}, Preferred unit=${profile.weight_unit || 'kg'}\n\n`
  }

  const { data: workouts } = await supabase
    .from('workouts')
    .select('id, name, started_at, finished_at, workout_exercises(exercise:exercises(name), sets(weight, reps, completed))')
    .eq('user_id', userId)
    .not('finished_at', 'is', null)
    .order('started_at', { ascending: false })
    .limit(10)

  if (!workouts?.length) {
    return `${profileCtx}User has no workout history yet.`
  }

  let ctx = `${profileCtx}User's recent workouts (last ${workouts.length}):\n`
  const prMap: Record<string, number> = {}

  for (const w of workouts as any[]) {
    const duration = w.finished_at
      ? Math.round((new Date(w.finished_at).getTime() - new Date(w.started_at).getTime()) / 60000)
      : 0

    let volume = 0
    const exerciseNames = new Set<string>()

    for (const we of w.workout_exercises || []) {
      const exName = we.exercise?.name
      if (exName) exerciseNames.add(exName)
      for (const s of we.sets || []) {
        if (!s.completed) continue
        volume += (s.weight || 0) * (s.reps || 0)
        if (exName && (!prMap[exName] || s.weight > prMap[exName])) {
          prMap[exName] = s.weight
        }
      }
    }

    ctx += `\n- ${w.name} on ${new Date(w.started_at).toDateString()}: ${duration} mins, ${volume}kg total volume, exercises: ${Array.from(exerciseNames).join(', ')}`
  }

  ctx += `\n\nPersonal Records:\n`
  Object.entries(prMap).forEach(([ex, weight]) => {
    ctx += `- ${ex}: ${weight}kg\n`
  })

  return ctx
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ message: 'Unauthorized', error: true }, { status: 401 })
    }

    if (isRateLimited(user.id)) {
      return NextResponse.json(
        { message: 'Too many requests. Please wait a minute before messaging the coach again.', error: true },
        { status: 429 }
      )
    }

    const body = await req.json()
    const parsed = RequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { message: 'Invalid request payload.', error: true },
        { status: 400 }
      )
    }

    const { messages } = parsed.data
    const lastMessage = messages[messages.length - 1].content
    const context = await buildServerContext(user.id)

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: `User question: ${lastMessage}\n\nTraining context:\n${context}`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
        },
      })
    )

    return NextResponse.json({ message: response.text })
  } catch (error) {
    const status = isRetryableOverload(error) ? 503 : 500
    const message =
      status === 503
        ? 'The AI coach is temporarily overloaded. Please try again in a moment.'
        : 'Failed to get a response from the AI coach.'
    return NextResponse.json({ message, error: true }, { status })
  }
}
