import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Clock, ExternalLink, Mail, MapPin, Phone } from 'lucide-react';
import { appConfig } from '@/config/app';
import { isValidEthiopianPhone } from '@/lib/format';
import { useSubmitPublicLead } from './hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const contactSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  phone: z
    .string()
    .refine(isValidEthiopianPhone, 'Enter a valid Ethiopian phone number (+251...)'),
  email: z.string().email('Enter a valid email').optional().or(z.literal('')),
  preferred_date: z.string().optional(),
  message: z.string().min(5, 'Please enter your message'),
});

type ContactValues = z.infer<typeof contactSchema>;

export default function ContactPage() {
  const submitLead = useSubmitPublicLead();
  const [sent, setSent] = useState(false);

  const form = useForm<ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: '',
      phone: '+251',
      email: '',
      preferred_date: '',
      message: '',
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    await submitLead.mutateAsync({
      name: values.name,
      phone: values.phone,
      email: values.email || undefined,
      source: values.preferred_date ? 'Book a Visit' : 'Contact form',
      preferred_date: values.preferred_date || undefined,
      message: values.message,
    });
    setSent(true);
    form.reset({ name: '', phone: '+251', email: '', preferred_date: '', message: '' });
  });

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-1">
        <h1 className="font-heading text-3xl font-bold tracking-tight">
          Contact & Showroom Location
        </h1>
        <p className="text-sm text-muted-foreground">
          Visit us in Bole Medhanialem or send a message to schedule a showroom viewing.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Showroom Info & Styled Map Placeholder */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardContent className="space-y-4 pt-6 text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
                <div>
                  <p className="font-semibold">Address</p>
                  <p className="text-muted-foreground">{appConfig.dealershipAddress}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
                <div>
                  <p className="font-semibold">Phone</p>
                  <p className="text-muted-foreground">{appConfig.dealershipPhone}</p>
                  <p className="text-muted-foreground">{appConfig.dealershipMobile}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
                <div>
                  <p className="font-semibold">Email</p>
                  <p className="text-muted-foreground">{appConfig.dealershipEmail}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
                <div className="w-full">
                  <p className="font-semibold">Opening Hours</p>
                  <ul className="mt-1 space-y-1 text-muted-foreground">
                    {appConfig.openingHours.map((h) => (
                      <li key={h.days} className="flex justify-between">
                        <span>{h.days}</span>
                        <span className="font-medium text-foreground">{h.hours}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Styled Map Placeholder Card (Zero external map API keys) */}
          <Card className="overflow-hidden">
            <div className="relative h-52 w-full bg-graphite-900">
              <svg
                viewBox="0 0 420 210"
                className="h-full w-full"
                role="img"
                aria-label={`${appConfig.brand.name} Showroom stylized location map`}
              >
                <rect width="420" height="210" fill="#171B22" />
                <path d="M0 65 L420 95 M0 155 L420 120 M110 0 L150 210 M280 0 L245 210" stroke="#2B3340" strokeWidth="8" />
                <path d="M25 180 L390 35" stroke="#394456" strokeWidth="14" strokeLinecap="round" />
                <circle cx="215" cy="105" r="28" fill="#F25C2A" opacity="0.2" />
                <circle cx="215" cy="105" r="10" fill="#F25C2A" />
                <circle cx="215" cy="105" r="4" fill="#FFFFFF" />
                <rect x="232" y="88" width="124" height="32" rx="6" fill="#0E1116" stroke="#334155" />
                <text x="242" y="108" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="sans-serif">
                  {appConfig.brand.shortName} Showroom
                </text>
              </svg>
            </div>
            <div className="flex items-center justify-between p-4">
              <span className="text-xs text-muted-foreground">
                Bole Medhanialem · Addis Ababa
              </span>
              <Button asChild size="sm" variant="outline">
                <a href={appConfig.mapsUrl} target="_blank" rel="noreferrer">
                  Open in Maps
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </Card>
        </div>

        {/* Right: Lead Form */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Send an Inquiry or Book a Visit</CardTitle>
            <CardDescription>
              Messages go directly to our showroom leads queue for rapid follow-up.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="rounded-input border border-success/30 bg-success-tint/50 p-6 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-8 w-8 text-success" />
                <h3 className="font-heading text-lg font-bold">Thank You!</h3>
                <p className="text-sm text-muted-foreground">
                  Your message has been received. Our team will reach out shortly.
                </p>
                <Button variant="outline" onClick={() => setSent(false)}>
                  Send Another Inquiry
                </Button>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="c-name">Full Name *</Label>
                    <Input id="c-name" {...form.register('name')} placeholder="Abebe Kebede" />
                    {form.formState.errors.name && (
                      <p role="alert" className="text-xs text-danger">{form.formState.errors.name.message}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="c-phone">Phone (+251) *</Label>
                    <Input id="c-phone" {...form.register('phone')} placeholder="+251911234567" />
                    {form.formState.errors.phone && (
                      <p role="alert" className="text-xs text-danger">{form.formState.errors.phone.message}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="c-email">Email (Optional)</Label>
                    <Input id="c-email" type="email" {...form.register('email')} placeholder="you@example.com" />
                    {form.formState.errors.email && (
                      <p role="alert" className="text-xs text-danger">{form.formState.errors.email.message}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="c-date">Preferred Visit Date (Optional)</Label>
                    <Input
                      id="c-date"
                      type="date"
                      min={new Date().toISOString().slice(0, 10)}
                      {...form.register('preferred_date')}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-message">Message *</Label>
                  <Textarea
                    id="c-message"
                    rows={4}
                    {...form.register('message')}
                    placeholder="Tell us which model you are interested in or any questions..."
                  />
                  {form.formState.errors.message && (
                    <p role="alert" className="text-xs text-danger">{form.formState.errors.message.message}</p>
                  )}
                </div>
                <Button type="submit" size="lg" disabled={submitLead.isPending}>
                  {submitLead.isPending ? 'Sending...' : 'Submit Inquiry'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
