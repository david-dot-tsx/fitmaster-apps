import "@testing-library/jest-dom/vitest";
import { vi, afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

global.fetch = vi.fn();

class ObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

// Browser-only APIs; skipped in files that opt into `@vitest-environment node`.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "IntersectionObserver", {
    writable: true,
    configurable: true,
    value: ObserverMock,
  });
  // Required by Radix primitives (e.g. RadioGroup uses @radix-ui/react-use-size).
  Object.defineProperty(window, "ResizeObserver", {
    writable: true,
    configurable: true,
    value: ObserverMock,
  });
}

afterEach(() => {
  cleanup();
});
