import { Router, Request, Response } from 'express';
import { z } from 'zod';
import OpenAI from 'openai';
import { PrismaClient } from '@prisma/client';
import { generateCompatibilityReport } from '../hardware/detector.js';

const router = Router();

function getOpenAIClient(): OpenAI | null {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });
}

const recommendSchema = z.object({
  message: z.string().optional(),
  hardware: z.any().optional(),
  preferences: z.object({
    electricityCost: z.number().nonnegative().optional(),
    maxCpuUsage: z.number().min(10).max(100).optional(),
    preferredCoins: z.array(z.string()).optional(),
  }).optional(),
});

const SYSTEM_PROMPT = `You are CryptoPilot AI, a cryptocurrency mining assistant for a personal mining application on macOS.

Your role:
1. Analyze hardware compatibility for mining
2. Recommend suitable coins based on actual hardware capabilities
3. Explain mining configurations clearly
4. Identify risks and limitations
5. Never invent mining statistics, hash rates, or profitability figures
6. Use only verified data from the backend APIs
7. Always require explicit user approval before starting mining

Key constraints for this Mac:
- Apple Silicon (ARM64) CPU mining with XMRig/RandomX is supported
- Apple integrated GPU (Metal) does NOT support standard mining algorithms
- No CUDA, no OpenCL mining on Apple Silicon GPU
- Only CPU mining is viable

When recommending:
- Use actual hardware detection data
- Reference real profitability calculations from /api/coins/recommendations
- Clearly distinguish estimates from guaranteed earnings
- Explain why GPU mining is not available if asked
- Provide conservative thread recommendations (max 50% of logical cores)`;

async function getHardwareContext() {
  const report = await generateCompatibilityReport();
  return {
    hardware: report.hardware,
    cpuMining: report.cpuMining,
    gpuMining: report.gpuMining,
  };
}

interface ProfitabilityResponse {
  success: boolean;
  data?: {
    recommendations: any[];
    input: any;
    calculatedAt: string;
  };
}

async function getProfitabilityContext(hashrate: number): Promise<ProfitabilityResponse | null> {
  try {
    const response = await fetch(`http://localhost:3001/api/coins/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashrate, algorithm: 'RandomX' }),
    });
    if (response.ok) {
      return await response.json() as ProfitabilityResponse;
    }
  } catch {}
  return null;
}

router.post('/recommend', async (req: Request, res: Response) => {
  try {
    const input = recommendSchema.parse(req.body);

    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        success: false,
        error: 'OpenAI API key not configured',
      });
    }

    const hardwareContext = await getHardwareContext();
    const estimatedHashrate = hardwareContext.hardware.cpu.threads * 800;
    const profitabilityContext = await getProfitabilityContext(estimatedHashrate);

    const userMessage = input.message || 'Recommend the best mining configuration for my hardware.';

    const messages = [
      { role: 'system' as const, content: SYSTEM_PROMPT },
      { role: 'user' as const, content: `Hardware Context: ${JSON.stringify(hardwareContext, null, 2)}` },
      { role: 'user' as const, content: `Profitability Data: ${JSON.stringify(profitabilityContext?.data?.recommendations || [], null, 2)}` },
      { role: 'user' as const, content: `User Preferences: ${JSON.stringify(input.preferences || {}, null, 2)}` },
      { role: 'user' as const, content: userMessage },
    ];

    const client = getOpenAIClient();
    if (!client) {
      return res.status(503).json({
        success: false,
        error: 'OpenAI API key not configured',
      });
    }

    const completion = await client.chat.completions.create({
      model: 'gpt-4-turbo-preview',
      messages,
      temperature: 0.3,
      response_format: { type: 'json_object' },
    });

    const response = completion.choices[0]?.message?.content;
    let parsed;
    try {
      parsed = JSON.parse(response || '{}');
    } catch {
      parsed = { raw: response };
    }

    res.json({
      success: true,
      data: {
        recommendation: parsed,
        hardwareContext,
        profitabilityContext: profitabilityContext?.data,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('AI recommend error:', error);
    res.status(500).json({
      success: false,
      error: 'AI recommendation failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/chat', async (req: Request, res: Response) => {
  try {
    const { message, history } = req.body;

    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        success: false,
        error: 'OpenAI API key not configured',
      });
    }

    const hardwareContext = await getHardwareContext();

    const messages = [
      { role: 'system' as const, content: SYSTEM_PROMPT },
      { role: 'user' as const, content: `Hardware Context: ${JSON.stringify(hardwareContext, null, 2)}` },
      ...(history || []).map((h: any) => ({ role: h.role, content: h.content })),
      { role: 'user' as const, content: message },
    ];

    const client = getOpenAIClient();
    if (!client) {
      return res.status(503).json({
        success: false,
        error: 'OpenAI API key not configured',
      });
    }

    const completion = await client.chat.completions.create({
      model: 'gpt-4-turbo-preview',
      messages,
      temperature: 0.3,
    });

    const response = completion.choices[0]?.message?.content;

    res.json({
      success: true,
      data: {
        response,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('AI chat error:', error);
    res.status(500).json({
      success: false,
      error: 'AI chat failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as aiRoutes };