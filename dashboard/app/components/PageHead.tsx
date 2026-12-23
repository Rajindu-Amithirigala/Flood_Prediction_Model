export default function PageHead({ title, intro }: { title: string; intro?: React.ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {intro && <p>{intro}</p>}
    </header>
  );
}
