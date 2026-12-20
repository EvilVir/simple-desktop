// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Cogl from 'gi://Cogl';

// Cogl finds the GLSL program of a pipeline in its program cache by the
// snippet objects, not by their source. A pipeline made again with a new
// snippet of the same source (the effect templates are dropped when the
// extension is disabled and made again when it is enabled, at each screen
// unlock) compiled and linked the same shader again and counted as one more
// program ("Over 50 separate programs have been generated"). So a source
// keeps its snippet for the session; Cogl's cache holds it as long anyway.
const snippets = new Map();

export function fragmentSnippet(declarations, source) {
    const key = `${declarations}\0${source}`;
    let snippet = snippets.get(key);
    if (!snippet) {
        snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declarations, source);
        snippets.set(key, snippet);
    }
    return snippet;
}
