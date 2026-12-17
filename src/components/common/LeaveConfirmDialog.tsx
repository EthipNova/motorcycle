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

interface LeaveConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmLeave: () => void;
  title?: string;
  description?: string;
}

/** Confirmation modal shown when navigating away from a form/wizard with unsaved input */
export function LeaveConfirmDialog({
  open,
  onOpenChange,
  onConfirmLeave,
  title = 'Leave New Sale Wizard?',
  description = 'You have entered draft sale details. Leaving now will discard your unsaved changes.',
}: LeaveConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-warning">
            <AlertTriangle className="h-5 w-5" />
            <DialogTitle className="text-foreground">{title}</DialogTitle>
          </div>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Stay in Wizard
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirmLeave}>
            Discard & Leave
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
