/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
import type { Express, Request, Response, NextFunction } from "express";
type Layer = {
  handle: ((...args: any[]) => any) & { stack?: Layer[] };
  route?: { stack?: Layer[] };
};
export function installAsyncErrorBoundary(app: Express): void {
  const walk = (layers: Layer[]) => {
    for (const layer of layers) {
      if (layer.route?.stack) walk(layer.route.stack);
      else if (layer.handle.stack) walk(layer.handle.stack);
      else if (layer.handle.constructor.name === "AsyncFunction") {
        const handler = layer.handle;
        layer.handle = function (
          req: Request,
          res: Response,
          next: NextFunction
        ) {
          Promise.resolve(handler(req, res, next)).catch(next);
        };
      }
    }
  };
  walk(
    (app as unknown as { _router?: { stack?: Layer[] } })._router?.stack || []
  );
}
