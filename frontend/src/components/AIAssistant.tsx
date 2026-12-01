'use client';

import { useState } from 'react';
import { apiPost } from '@/hooks/useApi';
import { toast } from 'react-hot-toast';
import { Bot, Send, Loader2, Copy, Check, Sparkles, AlertTriangle, Cpu, Zap, Database } from 'lucide-react';
import { clsx } from 'clsx';
import { useHardware } from '@/hooks/useHardware';

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  data?: any;
}

const QUICK_PROMPTS = [
  'Find the most suitable coin for my Mac',
  'Check whether GPU mining is supported',
  'Recommend the best mining configuration',
  'Estimate daily mining rewards',
  'Why is my mining process not starting?',
  'Explain my current mining performance',
  'Check my mining pool balance',
];

export function AIAssistant() {
  const { compatibility } = useHardware();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);

  const sendMessage = async (text: string) => {
    if (!text.trim() || loading) return;

    const userMessage = text.trim();
    setInput('');
    setShowSuggestions(false);

    setMessages(prev => [...prev, { role: 'user', content: userMessage, timestamp: new Date() }]);
    setLoading(true);

    try {
      const data = await apiPost<{ recommendation: any }>('/ai/recommend', {
        message: userMessage,
        hardware: compatibility?.hardware,
      });

      const response = data.recommendation?.response || data.recommendation?.analysis || JSON.stringify(data.recommendation, null, 2);

      setMessages(prev => [...prev, {
        role: 'assistant',
        content: response,
        timestamp: new Date(),
        data: data,
      }]);
    } catch (err: any) {
      toast.error(err.message || 'AI request failed');
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Error: ${err.message || 'Failed to get AI response'}`,
        timestamp: new Date(),
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = () => sendMessage(input);

  const handleQuickPrompt = (prompt: string) => {
    sendMessage(prompt);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  if (!compatibility) return <div className="flex items-center justify-center h-full">Loading...</div>;

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto w-full">
      <div className="mb-6">
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-primary" />
          AI Assistant
        </h2>
        <p className="text-muted-foreground">Ask about mining configuration, hardware compatibility, or profitability</p>
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 mb-4" id="messages">
        {messages.length === 0 && showSuggestions && (
          <div className="space-y-4">
            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-medium mb-3 flex items-center gap-2">
                <Bot className="w-5 h-5" />
                How can I help?
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QUICK_PROMPTS.map((prompt, i) => (
                  <button
                    key={i}
                    onClick={() => handleQuickPrompt(prompt)}
                    className="p-3 bg-muted/50 border border-border rounded-lg text-left hover:bg-accent transition-colors text-sm"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <HardwareContextCard compatibility={compatibility} />
          </div>
        )}

        {messages.map((msg, i) => (
          <MessageBubble key={i} message={msg} onCopy={copyToClipboard} />
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>AI is thinking...</span>
          </div>
        )}
      </div>

      <div className="border-t border-border pt-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask about mining..."
            className="flex-1 bg-input border border-border rounded-lg px-4 py-3 text-foreground placeholder:text-muted-foreground"
            disabled={loading}
          />
          <button
            onClick={handleSend}
            disabled={loading || !input.trim()}
            className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            <Send className="w-5 h-5" />
            Send
          </button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          AI responses use real hardware data and profitability calculations. Never shares private keys.
        </p>
      </div>
    </div>
  );
}

function MessageBubble({ message, onCopy }: { message: Message; onCopy: (text: string) => void }) {
  return (
    <div className={clsx('flex gap-3', message.role === 'user' && 'justify-end')}>
      <div
        className={clsx(
          'max-w-[80%] rounded-2xl px-4 py-3',
          message.role === 'user'
            ? 'bg-primary text-primary-foreground rounded-br-md'
            : 'bg-card border border-border rounded-bl-md'
        )}
      >
        <div className="text-sm whitespace-pre-wrap">{message.content}</div>
        {message.data && (
          <details className="mt-2">
            <summary className="text-xs text-muted-foreground cursor-pointer">View raw data</summary>
            <pre className="mt-2 text-xs bg-muted/50 p-2 rounded overflow-x-auto">{JSON.stringify(message.data, null, 2)}</pre>
          </details>
        )}
        <div className="flex items-center gap-2 mt-2">
          <span className="text-xs text-muted-foreground">{message.timestamp.toLocaleTimeString()}</span>
          <button
            onClick={() => onCopy(message.content)}
            className="p-1 hover:bg-accent rounded text-xs text-muted-foreground"
            title="Copy"
          >
            <Copy className="w-4 h-4" />
          </button>
        </div>
      </div>
      {message.role === 'assistant' && (
        <Bot className="w-6 h-6 text-primary mt-auto mb-1" />
      )}
      {message.role === 'user' && (
        <div className="w-6 h-6 text-muted-foreground mt-auto mb-1" />
      )}
    </div>
  );
}

function HardwareContextCard({ compatibility }: { compatibility: any }) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <h4 className="font-medium mb-3 flex items-center gap-2">
        <Database className="w-4 h-4" />
        Current Hardware Context
      </h4>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div><span className="text-muted-foreground">CPU: </span><span className="font-mono">{compatibility.hardware.cpu.model}</span></div>
        <div><span className="text-muted-foreground">Threads: </span><span className="font-mono">{compatibility.hardware.cpu.threads}</span></div>
        <div><span className="text-muted-foreground">GPU: </span><span className="font-mono">{compatibility.hardware.gpu.vendor} {compatibility.hardware.gpu.model}</span></div>
        <div><span className="text-muted-foreground">GPU Mining: </span><span className={compatibility.gpuMining.supported ? 'text-mining-green' : 'text-mining-red'}>{compatibility.gpuMining.supported ? 'Yes' : 'No'}</span></div>
        <div className="col-span-2"><span className="text-muted-foreground">Algorithms: </span><span className="font-mono">{compatibility.cpuMining.algorithms.join(', ')}</span></div>
      </div>
    </div>
  );
}