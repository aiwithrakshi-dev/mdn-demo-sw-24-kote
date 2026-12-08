/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import "./button.css";

const buttonVariants = cva("kote-ui-button", {
  variants: {
    variant: {
      default: "kote-ui-button--default",
      destructive: "kote-ui-button--destructive",
      outline: "kote-ui-button--outline",
      secondary: "kote-ui-button--secondary",
      ghost: "kote-ui-button--ghost",
      link: "kote-ui-button--link",
    },
    size: {
      default: "kote-ui-button--md",
      sm: "kote-ui-button--sm",
      lg: "kote-ui-button--lg",
      icon: "kote-ui-button--icon",
      "icon-sm": "kote-ui-button--icon-sm",
      "icon-lg": "kote-ui-button--icon-lg",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
export { Button, buttonVariants };
