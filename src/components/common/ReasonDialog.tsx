import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { strings } from '@/config/strings';

interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  confirmVariant?: 'destructive' | 'default' | 'secondary';
  placeholder?: string;
  isLoading?: boolean;
  extraContent?: React.ReactNode;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  confirmVariant = 'destructive',
  placeholder = 'Enter a clear reason for the audit log...',
  isLoading = false,
  extraContent,
  onConfirm,
}: ReasonDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setReason('');
      setError(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError(strings.common.reasonRequired);
      return;
    }
    setError(null);
    await onConfirm(reason.trim());
    setReason('');
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-danger">
            <AlertTriangle className="h-5 w-5" />
            <DialogTitle className="text-foreground">{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {extraContent}
          <div className="space-y-1.5">
            <Label htmlFor="reason-input">Reason (Required)</Label>
            <Textarea
              id="reason-input"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'reason-error' : undefined}
              placeholder={placeholder}
              rows={3}
              required
            />
            {error && (
              <p id="reason-error" role="alert" className="text-xs font-medium text-danger">
                {error}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              {strings.common.noHardDeletesNotice}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" variant={confirmVariant} disabled={isLoading}>
              {isLoading ? 'Saving...' : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
