import { PageHeader, Section } from './_shared';

const DRAFT = 'Draft for early access. This document has not been reviewed by a lawyer and will be updated before public launch.';

export function Privacy() {
  return (
    <>
      <PageHeader eyebrow="Legal" title="Privacy Policy" intro={DRAFT} />
      <Section>
        <div className="prose-apni mx-auto max-w-3xl">
          <h2>What we collect</h2>
          <p>The current version of Apni Editing does not collect personal data. There are no accounts, no analytics and no tracking cookies.</p>
          <h2>Your media and projects</h2>
          <p>Videos, audio and project files you import are stored in your browser's local storage (IndexedDB) on your device. They are not uploaded to our servers or any third party. Exported videos are saved directly to your device.</p>
          <h2>Preferences</h2>
          <p>Small settings such as theme and editor mode are stored in your browser's localStorage.</p>
          <h2>Deleting your data</h2>
          <p>Delete projects from the Projects page, use "Delete all local data" in Settings, or clear this site's data in your browser.</p>
          <h2>Future changes</h2>
          <p>If we add accounts, cloud sync or AI features that process data on a server, we will update this policy and ask for your consent first.</p>
        </div>
      </Section>
    </>
  );
}

export function Terms() {
  return (
    <>
      <PageHeader eyebrow="Legal" title="Terms & Conditions" intro={DRAFT} />
      <Section>
        <div className="prose-apni mx-auto max-w-3xl">
          <h2>Using Apni Editing</h2>
          <p>Apni Editing is provided free of charge during early access, "as is", without warranties of any kind. Features may change.</p>
          <h2>Your content</h2>
          <p>You keep all rights to the media you edit and export. You are responsible for having the rights to any footage, music or text you use.</p>
          <h2>Acceptable use</h2>
          <p>Don't use Apni Editing to create unlawful content or to infringe other people's rights.</p>
          <h2>Data loss</h2>
          <p>Projects are stored in your browser. Browsers can clear this storage; keep your own copies of important media and exports. We are not liable for lost local data.</p>
          <h2>Third-party software</h2>
          <p>Apni Editing uses open-source software, including Mediabunny (MPL-2.0), React (MIT) and Lucide icons (ISC). Video encoding uses your browser's built-in codecs.</p>
        </div>
      </Section>
    </>
  );
}
