/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
declare module "cookie" {
  export function parse(
    str: string,
    options?: Record<string, unknown>
  ): Record<string, string>;
}
