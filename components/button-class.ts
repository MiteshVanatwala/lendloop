// Not a client module, because server components style links with it too.

export type Variant = "primary" | "accent" | "secondary" | "danger";

export function buttonClass(variant: Variant = "primary", size: "md" | "lg" = "md") {
  const variants = {
    primary: "bg-brand text-white hover:bg-brand-dark",
    accent: "bg-tool text-ink hover:bg-tool-dark",
    secondary: "border border-line bg-white text-ink hover:border-muted",
    danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
  };
  const sizes = { md: "min-h-10 px-4 text-sm", lg: "min-h-12 px-6 text-base" };
  return `inline-flex items-center justify-center rounded-md font-medium transition-colors disabled:opacity-60 ${variants[variant]} ${sizes[size]}`;
}
