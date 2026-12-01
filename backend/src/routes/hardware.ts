import { Router, Request, Response } from 'express';
import { generateCompatibilityReport, formatHardwareSummary } from '../hardware/detector.js';

const router = Router();

router.get('/hardware', async (req: Request, res: Response) => {
  try {
    const report = await generateCompatibilityReport();
    res.json({
      success: true,
      data: report,
    });
  } catch (error) {
    console.error('Hardware detection error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to detect hardware',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/compatibility', async (req: Request, res: Response) => {
  try {
    const report = await generateCompatibilityReport();
    const summary = formatHardwareSummary(report.hardware);

    res.json({
      success: true,
      data: {
        ...report,
        summary,
      },
    });
  } catch (error) {
    console.error('Compatibility report error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to generate compatibility report',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export { router as hardwareRoutes };