import { STATUS_CODES } from "node:http";
import { OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { logger } from "./logger.ts";

export type AppEnv = { Variables: { requestId: string } };

const ProblemSchema = z
  .object({
    type: z.string().openapi({ description: "URI that identifies the problem type." }),
    title: z.string().openapi({ description: "Short summary of the problem type." }),
    status: z.int().openapi({ description: "HTTP status code." }),
    detail: z.string().optional().openapi({ description: "What went wrong in this request." }),
    request_id: z
      .string()
      .openapi({ description: "Correlation identifier, also written to the logs." }),
    errors: z
      .array(
        z.object({
          type: z.string(),
          loc: z.array(z.union([z.string(), z.int()])),
          msg: z.string(),
        }),
      )
      .optional()
      .openapi({ description: "Invalid fields of a request that fails validation." }),
  })
  .openapi("Problem");

type Problem = z.infer<typeof ProblemSchema>;

/** Add to the `responses` of every route, so the generated web types know the error shape. */
export const problemResponse = {
  default: {
    description: "Error",
    content: { "application/problem+json": { schema: ProblemSchema } },
  },
};

function problem(
  c: Context<AppEnv>,
  status: number,
  extra: Pick<Problem, "detail" | "errors">,
): Response {
  const body: Problem = {
    type: "about:blank",
    title: STATUS_CODES[status] ?? "Error",
    status,
    ...extra,
    request_id: c.get("requestId"),
  };
  return c.body(JSON.stringify(body), status as ContentfulStatusCode, {
    "Content-Type": "application/problem+json",
  });
}

/**
 * Router for one group of endpoints. Always use this instead of `new OpenAPIHono()`:
 * a router does not inherit the hook, and without it a failed validation has another shape.
 */
export function createRouter() {
  return new OpenAPIHono<AppEnv>({
    strict: false,
    defaultHook: (result, c) => {
      if (result.success) return;
      return problem(c, 422, {
        detail: "The request is not valid.",
        // Only these fields: others can hold what the user typed.
        errors: result.error.issues.map((issue) => ({
          type: issue.code,
          loc: [
            result.target,
            ...issue.path.map((key) => (typeof key === "number" ? key : String(key))),
          ],
          msg: issue.message,
        })),
      });
    },
  });
}

export const handleNotFound: NotFoundHandler<AppEnv> = (c) =>
  problem(c, 404, { detail: "Not Found" });

export const handleError: ErrorHandler<AppEnv> = (error, c) => {
  if (error instanceof HTTPException) {
    return problem(c, error.status, { detail: error.message || STATUS_CODES[error.status] });
  }
  logger.error({ err: error }, "Unhandled exception");
  return problem(c, 500, { detail: "The server could not process the request." });
};
