import type { ComponentProps } from "react";

/** A link that opens in a new tab without giving the opened page access to this one. */
export function ExternalLink(props: Omit<ComponentProps<"a">, "target" | "rel">) {
  return <a {...props} target="_blank" rel="noreferrer" />;
}
