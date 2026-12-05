import { Suspense } from "react";
import { FlightSearchResults } from "../search";

export const metadata = { title: "Resultados de voos", robots: { index: false } };

export default function ResultsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl p-6" role="status">A preparar a pesquisa…</main>}>
      <FlightSearchResults />
    </Suspense>
  );
}
