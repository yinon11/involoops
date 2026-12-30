import { ApiError } from "@/lib/api/errors";
import { productErrorsForApi } from "./bulk-api";
import { ProductCodeConflictError, ProductValidationError } from "./service";

/** Service errors → Problem Details. Returns null for anything else. */
export function productApiError(err: unknown): ApiError | null {
  if (err instanceof ProductCodeConflictError) {
    return new ApiError({
      code: "conflict",
      status: 409,
      title:
        err.field === "barcode"
          ? "Another item already has this barcode"
          : "Another item already has this SKU",
    });
  }
  if (err instanceof ProductValidationError) {
    return new ApiError({
      code: "validation_failed",
      status: 422,
      title: "Item failed validation",
      errors: productErrorsForApi(err.errors),
    });
  }
  return null;
}
