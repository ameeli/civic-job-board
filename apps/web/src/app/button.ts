// The app's pill buttons as Tailwind class lists, so a <button>, a <Link>, and an <ExternalLink> look the same.
const button = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border px-5 py-2.5 font-semibold no-underline "
  + "transition-[background-color] duration-120 ease-[ease] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const primaryButton = `${button} border-transparent bg-accent text-accent-ink hover:bg-accent-hover`;
export const quietButton = `${button} border-line bg-transparent text-ink hover:bg-hover`;
