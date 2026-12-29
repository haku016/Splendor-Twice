// Register the DOM matchers on the same `expect` the tests import. The package's own
// '@testing-library/jest-dom/vitest' entry loads vitest on its own and, now and then,
// extended a different `expect` instance: 22 tests failed with "Invalid Chai property".
import type {} from '@testing-library/jest-dom/vitest';
import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/preact';
import { afterEach, expect } from 'vitest';

expect.extend(matchers);

afterEach(() => {
  cleanup();
  localStorage.clear();
});
