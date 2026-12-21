// SPDX-License-Identifier: GPL-2.0-or-later
// Check that Dark Acrylic with Glass leaves the stage still while nothing changes
ext => {
    const state = global.testStill;
    const counts = [...state.snippets.values()];
    state.enabledSnippets = new Map(state.snippets);
    state.snippets.clear();
    const effects = [];
    const visit = actor => {
        for (const effect of actor.get_effects()) {
            if (effect.get_name()?.startsWith("simple-taskbar"))
                effects.push(effect.get_name());
        }
        actor.get_children().forEach(visit);
    };
    visit(global.stage);
    const parked = state.parked.filter(surface => surface.actor !== null).length;
    delete state.parked;
    return (counts.length > 0 && counts.every(count => count === 1) && !effects.length && !parked) ||
        JSON.stringify([counts, effects, parked]);
};
