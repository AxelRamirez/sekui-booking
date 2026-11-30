import { notFound } from "next/navigation";

/** Unknown back-office paths get the back office's own not-found page. */
export default function CatchAll() {
  notFound();
}
