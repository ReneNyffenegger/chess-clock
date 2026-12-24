const $ = id => document.getElementById(id);

// Attach an event handler to an event target.
$.on = (eventName, target) => handler => target.addEventListener(eventName, handler);

// Provide a shorthand for click handlers.
$.onClick = target => $.on('click', target);

export default $;
