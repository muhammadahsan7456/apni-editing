import { useState } from 'react';
import { PageHeader, Section } from './_shared';
import { Button } from '../../components/ui/Button';
import { sanitizeText } from '../../utils/format';

export default function Contact() {
  const [sent, setSent] = useState(false);
  return (
    <>
      <PageHeader eyebrow="Contact" title="Get in touch" intro="Our contact backend isn't live yet, so this form can't send messages. It will be connected before public launch." />
      <Section>
        <form
          className="mx-auto max-w-xl space-y-4 rounded-2xl border border-ink-200 bg-white p-6 dark:border-ink-800 dark:bg-ink-900"
          onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); sanitizeText(String(f.get('message') ?? '')); setSent(true); }}
        >
          <div><label className="label" htmlFor="c-name">Name</label><input id="c-name" name="name" required maxLength={80} className="field" /></div>
          <div><label className="label" htmlFor="c-email">Email</label><input id="c-email" name="email" type="email" required maxLength={120} className="field" /></div>
          <div><label className="label" htmlFor="c-msg">Message</label><textarea id="c-msg" name="message" required maxLength={2000} rows={5} className="field" /></div>
          <Button type="submit" variant="primary" className="w-full">Send message</Button>
          {sent && <p role="status" className="text-sm text-saffron-400">Thanks! Message sending isn't connected yet, so nothing was sent. Please check back after launch.</p>}
        </form>
      </Section>
    </>
  );
}
