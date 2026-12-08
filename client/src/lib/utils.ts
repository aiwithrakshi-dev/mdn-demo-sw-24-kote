/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
