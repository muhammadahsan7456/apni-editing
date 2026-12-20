import { LinkButton } from '../../components/ui/Button';
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-32 text-center">
      <p className="font-display text-7xl font-bold brand-text">404</p>
      <h1 className="mt-4 text-2xl font-semibold">This page got cut from the timeline.</h1>
      <LinkButton to="/" variant="primary" className="mt-8">Back home</LinkButton>
    </div>
  );
}
