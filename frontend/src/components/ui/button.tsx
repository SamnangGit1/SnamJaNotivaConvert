import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "default" | "sm" | "icon";
};

const variants = {
  primary: "bg-brand text-white shadow-sm hover:bg-brand-dark",
  secondary:
    "border border-slate-200 bg-white text-slate-700 hover:border-brand/30 hover:bg-brand-pale/60",
  ghost: "text-slate-600 hover:bg-slate-100",
};
const sizes = {
  default: "min-h-11 px-5",
  sm: "min-h-9 px-3.5 text-sm",
  icon: "size-10",
};

export function Button({
  className = "",
  variant = "primary",
  size = "default",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      type={type}
      {...props}
    />
  );
}
