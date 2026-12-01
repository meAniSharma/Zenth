import { GoogleGenAI } from '@google/genai'
import { NextRequest, NextResponse } from 'next/server'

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

export async function POST(req: NextRequest) {
  try {
    const { messages, context } = await req.json()
    const lastMessage = messages[messages.length - 1].content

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