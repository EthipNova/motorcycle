import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2 } from 'lucide-react';
import { isValidEthiopianPhone } from '@/lib/format';
import type { LeadSource } from '@/types';
import { useSubmitPublicLead } from './hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const inquirySchema = z.object({
  name: z.string().min(2, 'Full name is required'),
  phone: z
    .string()
    .refine(isValidEthiopianPhone, 'Enter a valid Ethiopian phone number (e.g. +251 911 234 567)'),
  email: z.string().email('Enter a valid email').optional().or(z.literal('')),
  preferred_date: z.string().optional(),
  message: z.string().min(5, 'Please share a brief note or question'),
});

type InquiryValues = z.infer<typeof inquirySchema>;

interface InquiryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'inquire' | 'visit';
  motorcycleId?: string;
  bikeTitle?: string;
}

export function InquiryDialog({
  open,
  onOpenChange,
  mode,
  motorcycleId,
  bikeTitle,
}: InquiryDialogProps) {
  const submitLead = useSubmitPublicLead();
  const [submitted, setSubmitted] = useState(false);

  const form = useForm<InquiryValues>({
    resolver: zodResolver(inquirySchema),
    defaultValues: {
      name: '',
      phone: '+251',
      email: '',
      preferred_date: '',
      message: bikeTitle
        ? mode === 'visit'
          ? `I would like to book a showroom visit to inspect the ${bikeTitle}.`
          : `I am interested in the ${bikeTitle}. Please share purchase details.`
        : '',
    },
  });

  const handleClose = (next: boolean) => {
    if (!next) {
      setSubmitted(false);
      form.reset();
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    if (mode === 'visit' && !values.preferred_date) {
      form.setError('preferred_date', { message: 'Select your preferred visit date' });
      return;
    }
    const source: LeadSource = mode === 'visit' ? 'Book a Visit' : 'Website inquiry';
    await submitLead.mutateAsync({
      name: values.name,
      phone: values.phone,
      email: values.email || undefined,
      source,
      motorcycle_id: motorcycleId,
      preferred_date: mode === 'visit' ? values.preferred_date : undefined,
      message: values.message,
    });
    setSubmitted(true);
  });

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        {submitted ? (
          <div className="py-6 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-tint text-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="font-heading text-lg font-bold">
              {mode === 'visit' ? 'Visit Request Received' : 'Inquiry Sent'}
            </h3>
            <p className="text-sm text-muted-foreground">
              Thank you! Our showroom team has logged your request and will reach out by phone shortly.
            </p>
            <Button className="mt-2" onClick={() => handleClose(false)}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {mode === 'visit' ? 'Book a Showroom Visit' : 'Inquire About Motorcycle'}
              </DialogTitle>
              <DialogDescription>
                {bikeTitle
                  ? `Regarding ${bikeTitle}. Leave your details and our team will respond promptly.`
                  : 'Schedule a visit at our Bole Medhanialem showroom.'}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="inq-name">Full Name *</Label>
                <Input id="inq-name" {...form.register('name')} placeholder="Abebe Bikila" />
                {form.formState.errors.name && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.name.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inq-phone">Phone (+251) *</Label>
                <Input id="inq-phone" {...form.register('phone')} placeholder="+251911234567" />
                {form.formState.errors.phone && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.phone.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inq-email">Email (Optional)</Label>
                <Input id="inq-email" type="email" {...form.register('email')} placeholder="you@example.com" />
                {form.formState.errors.email && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.email.message}</p>
                )}
              </div>

              {mode === 'visit' && (
                <div className="space-y-1.5">
                  <Label htmlFor="inq-date">Preferred Visit Date *</Label>
                  <Input
                    id="inq-date"
                    type="date"
                    min={new Date().toISOString().slice(0, 10)}
                    {...form.register('preferred_date')}
                  />
                  {form.formState.errors.preferred_date && (
                    <p role="alert" className="text-xs text-danger">
                      {form.formState.errors.preferred_date.message}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="inq-msg">Message *</Label>
                <Textarea id="inq-msg" rows={3} {...form.register('message')} />
                {form.formState.errors.message && (
                  <p role="alert" className="text-xs text-danger">{form.formState.errors.message.message}</p>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => handleClose(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitLead.isPending}>
                  {submitLead.isPending
                    ? 'Submitting...'
                    : mode === 'visit'
                      ? 'Request Visit'
                      : 'Send Inquiry'}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
