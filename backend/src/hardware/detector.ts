import { execFile } from 'child_process';
import { promisify } from 'util';
import Decimal from 'decimal.js';

const execFileAsync = promisify(execFile);

export interface HardwareInfo {
  platform: string;
  architecture: string;
  cpu: {
    manufacturer: string;
    model: string;
    cores: number;
    threads: number;
    architecture: string;
  };
  gpu: {
    vendor: string;
    model: string;
    memory: number | null;
    metalSupport: string | null;
    supported: boolean;
  };
  memory: {
    total: number;
  };
  os: {
    version: string;
    build: string;
  };
  supportedMiners: string[];
  supportedAlgorithms: string[];
}

export interface CompatibilityReport {
  hardware: HardwareInfo;
  cpuMining: {
    supported: boolean;
    algorithms: string[];
    recommendedMiners: string[];
    notes: string[];
  };
  gpuMining: {
    supported: boolean;
    algorithms: string[];
    recommendedMiners: string[];
    notes: string[];
    unsupportedReasons: string[];
  };
}

async function runCommand(command: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync(command, args, { timeout: 10000 });
    return stdout.trim();
  } catch (error) {
    return '';
  }
}

export async function detectHardware(): Promise<HardwareInfo> {
  const [platform, architecture, cpuModel, physicalCores, logicalCores, memSize, osVersion, osBuild, gpuInfo] = await Promise.all([
    runCommand('uname', ['-s']),
    runCommand('uname', ['-m']),
    runCommand('sysctl', ['-n', 'machdep.cpu.brand_string']),
    runCommand('sysctl', ['-n', 'hw.physicalcpu']),
    runCommand('sysctl', ['-n', 'hw.logicalcpu']),
    runCommand('sysctl', ['-n', 'hw.memsize']),
    runCommand('sw_vers', ['-productVersion']),
    runCommand('sw_vers', ['-buildVersion']),
    runCommand('system_profiler', ['SPDisplaysDataType']),
  ]);

  const gpu = parseGPUInfo(gpuInfo);

  const isAppleSilicon = architecture === 'arm64';
  const cpuArchitecture = isAppleSilicon ? 'ARM64 (Apple Silicon)' : 'x86_64 (Intel)';
  const cpuManufacturer = isAppleSilicon ? 'Apple' : 'Intel/AMD';

  const supportedMiners: string[] = ['XMRig'];
  const supportedAlgorithms: string[] = ['RandomX'];

  return {
    platform: platform || 'Darwin',
    architecture: architecture || 'unknown',
    cpu: {
      manufacturer: cpuManufacturer,
      model: cpuModel || 'Unknown',
      cores: parseInt(physicalCores) || 0,
      threads: parseInt(logicalCores) || 0,
      architecture: cpuArchitecture,
    },
    gpu: {
      ...gpu,
      supported: false,
    },
    memory: {
      total: parseInt(memSize) || 0,
    },
    os: {
      version: osVersion || 'Unknown',
      build: osBuild || 'Unknown',
    },
    supportedMiners,
    supportedAlgorithms,
  };
}

function parseGPUInfo(output: string): HardwareInfo['gpu'] {
  const lines = output.split('\n');
  let vendor = 'Unknown';
  let model = 'Unknown';
  let memory: number | null = null;
  let metalSupport: string | null = null;
  let inGPUSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.includes('Chipset Model:') || trimmed.includes('GPU:')) {
      inGPUSection = true;
      model = trimmed.split(':')[1]?.trim() || 'Unknown';
    }
    if (inGPUSection && trimmed.startsWith('Vendor:')) {
      vendor = trimmed.split(':')[1]?.trim() || 'Unknown';
    }
    if (inGPUSection && trimmed.startsWith('VRAM') || trimmed.startsWith('Memory:')) {
      const memStr = trimmed.split(':')[1]?.trim() || '';
      const match = memStr.match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
      if (match) {
        memory = match[2].toUpperCase() === 'GB'
          ? parseFloat(match[1]) * 1024
          : parseFloat(match[1]);
      }
    }
    if (inGPUSection && trimmed.startsWith('Metal')) {
      metalSupport = trimmed.split(':')[1]?.trim() || 'Unknown';
    }
    if (inGPUSection && trimmed === '') {
      inGPUSection = false;
    }
  }

  const isAppleGPU = vendor.includes('Apple') || model.includes('Apple');
  const supported = !isAppleGPU;

  return {
    vendor,
    model,
    memory,
    metalSupport,
    supported,
  };
}

export async function generateCompatibilityReport(): Promise<CompatibilityReport> {
  const hardware = await detectHardware();
  const notes: string[] = [];
  const gpuNotes: string[] = [];
  const unsupportedReasons: string[] = ['GPU mining is disabled (CPU-only mode)'];

  if (hardware.cpu.architecture.includes('Apple Silicon')) {
    notes.push('Apple Silicon detected - excellent RandomX performance with XMRig');
    notes.push('Native ARM64 XMRig builds available for optimal performance');
  }

  gpuNotes.push('GPU mining is disabled — CPU-only RandomX mining is enforced');

  return {
    hardware,
    cpuMining: {
      supported: true,
      algorithms: ['RandomX'],
      recommendedMiners: ['XMRig'],
      notes,
    },
    gpuMining: {
      supported: false,
      algorithms: [],
      recommendedMiners: [],
      notes: gpuNotes,
      unsupportedReasons,
    },
  };
}

export function formatHardwareSummary(hardware: HardwareInfo): string {
  const memGB = new Decimal(hardware.memory.total).div(1024 ** 3).toFixed(2);
  return `
Platform: ${hardware.platform} (${hardware.architecture})
CPU: ${hardware.cpu.manufacturer} ${hardware.cpu.model}
  Cores: ${hardware.cpu.cores} physical / ${hardware.cpu.threads} logical
  Architecture: ${hardware.cpu.architecture}
GPU: ${hardware.gpu.vendor} ${hardware.gpu.model}
  Memory: ${hardware.gpu.memory ? `${hardware.gpu.memory} MB` : 'Unknown'}
  Metal: ${hardware.gpu.metalSupport || 'N/A'}
  Mining Supported: ${hardware.gpu.supported ? 'Yes' : 'No'}
RAM: ${memGB} GB
macOS: ${hardware.os.version} (${hardware.os.build})
Supported Miners: ${hardware.supportedMiners.join(', ')}
Supported Algorithms: ${hardware.supportedAlgorithms.join(', ')}
  `.trim();
}