import React from 'react';
import { Loader2, Send } from '@/shared/icons';

interface CallChatInputProps {
  messageText: string;
  onMessageChange: (value: string) => void;
  onSend: () => void | Promise<void>;
  onClose?: () => void;
  disabled?: boolean;
  sending?: boolean;
}

const CallChatInput: React.FC<CallChatInputProps> = ({
  messageText,
  onMessageChange,
  onSend,
  disabled = false,
  sending = false,
}) => {
  const canSend = !disabled && !sending && messageText.trim().length > 0;

  return (
    <div className="flex items-end gap-2">
      <label className="sr-only" htmlFor="call-chat-input">
        Type a message
      </label>
      <textarea
        id="call-chat-input"
        rows={1}
        value={messageText}
        disabled={disabled}
        onChange={(e) => onMessageChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (canSend) void onSend();
          }
        }}
        placeholder="Type a message"
        className="max-h-24 min-h-[40px] flex-1 resize-none rounded-full border border-white/10 bg-[#2a2a2a] px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-white/40 focus:border-orange-400/60 focus:ring-2 focus:ring-orange-500/20 disabled:opacity-50"
      />
      <button
        type="button"
        onClick={() => void onSend()}
        disabled={!canSend}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-white shadow-sm transition hover:bg-[#ea580c] active:scale-95 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/30 disabled:shadow-none"
        aria-label={sending ? 'Sending message' : 'Send message'}
      >
        {sending ? (
          <Loader2 className="h-4 w-4 animate-spin text-white" />
        ) : (
          <Send className="h-4 w-4 text-white" />
        )}
      </button>
    </div>
  );
};

export default CallChatInput;
