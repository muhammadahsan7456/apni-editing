import { PageHeader, Section } from './_shared';

export default function About() {
  return (
    <>
      <PageHeader eyebrow="About" title="Video editing that feels like yours" intro="“Apni” means “your own”. Apni Editing is an independent project from Pakistan building a fast, private, browser-based editor for creators, marketers and small businesses." />
      <Section>
        <div className="prose-apni mx-auto max-w-3xl">
          <h2>What we believe</h2>
          <ul>
            <li><strong>Your footage is yours.</strong> Editing happens on your device. We don't upload your media.</li>
            <li><strong>Honest features.</strong> If a button is there, it works. Anything still in development is labelled.</li>
            <li><strong>Simple first, powerful later.</strong> Beginner Mode keeps things clean; Advanced Mode unlocks the details.</li>
            <li><strong>Accessible to everyone.</strong> A free tier that is actually useful, on the computer you already have.</li>
          </ul>
          <h2>Where we are</h2>
          <p>Apni Editing is in early access. The core editor, timeline, text, audio, color tools and MP4 export work today. AI tools, cloud sync and mobile apps are on the roadmap.</p>
        </div>
      </Section>
    </>
  );
}
