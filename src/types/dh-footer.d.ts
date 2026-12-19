// <dh-footer> is a custom element defined by https://www.dirthaven.net/dh.js (see AGENTS.md "Shared styles").
import 'preact';

declare module 'preact' {
  namespace JSX {
    interface IntrinsicElements {
      'dh-footer': HTMLAttributes<HTMLElement>;
    }
  }
}
