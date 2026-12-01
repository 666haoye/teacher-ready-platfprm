import { createHandler } from './app.js';
import { storage } from './_qoder/storage.mjs';

Deno.serve(createHandler(storage, Deno.env.toObject()));
