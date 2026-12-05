import { Suspense } from "react";
import { EditableFlightSearch, FlightSearch } from "./search";

export const metadata = { title: "Pesquisar voos" };

export default function FlightsPage() {
  return <Suspense fallback={<FlightSearch />}><EditableFlightSearch /></Suspense>;
}
