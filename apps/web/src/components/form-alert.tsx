/** Form-level error message (one that belongs to no single field). Renders nothing when there is none. */
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-pill bg-destructive-soft px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}
