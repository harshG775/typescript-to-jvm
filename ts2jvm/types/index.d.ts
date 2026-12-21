// Editor/tsc declarations for the Android and Java classes ts2jvm programs can import.
// Hand-written for now and deliberately small; the compiler itself reads the real classes from android.jar,
// so anything that exists there can be imported even if it isn't declared here yet.
// Numbers are `number` everywhere: ts2jvm converts to and from Java int/float/long at each call.

declare module 'android.content' {
    export interface SharedPreferencesEditor {
        putString(key: string, value: string): SharedPreferencesEditor;
        apply(): void;
    }

    export interface SharedPreferences {
        getString(key: string, defaultValue: string): string;
        edit(): SharedPreferencesEditor;
    }

    export class Context {
        getSharedPreferences(name: string, mode: number): SharedPreferences;
    }
}

declare module 'android.os' {
    export class Bundle {}
}

declare module 'android.util' {
    export class Log {
        static d(tag: string, msg: string): number;
        static e(tag: string, msg: string): number;
        static i(tag: string, msg: string): number;
        static w(tag: string, msg: string): number;
    }
}

declare module 'android.graphics' {
    export class Color {
        /** Parses '#RRGGBB' or '#AARRGGBB' into an Android color. */
        static parseColor(colorString: string): number;
    }
}

declare module 'android.view' {
    import { Context } from 'android.content';

    export class View {
        static readonly VISIBLE: number;
        static readonly INVISIBLE: number;
        static readonly GONE: number;
        constructor(context: Context);
        setId(id: number): void;
        setPadding(left: number, top: number, right: number, bottom: number): void;
        setBackgroundColor(color: number): void;

        // Kotlin-style properties: `view.id = 3` calls setId(3), `view.visibility` calls getVisibility().
        id: number;
        visibility: number;
        /** Write-only: there is no getter. */
        set backgroundColor(color: number);
    }

    export class KeyEvent {
        getKeyCode(): number;
    }

    export class ViewGroup extends View {
        addView(child: View): void;
    }
}

declare module 'android.widget' {
    import { Context } from 'android.content';
    import { CharSequence } from 'java.lang';
    import { View, ViewGroup } from 'android.view';

    export class TextView extends View {
        constructor(context: Context);
        setText(text: string): void;
        setTextSize(size: number): void;
        setTextColor(color: number): void;

        get text(): CharSequence;
        set text(value: string);
        textSize: number;
        /** Write-only: there is no getter. */
        set textColor(color: number);
    }

    /** Orientation: 0 = horizontal, 1 = vertical. */
    export class LinearLayout extends ViewGroup {
        static readonly HORIZONTAL: number;
        static readonly VERTICAL: number;
        constructor(context: Context);
        setOrientation(orientation: number): void;
    }

    export class ScrollView extends ViewGroup {
        constructor(context: Context);
    }
}

declare module 'android.app' {
    import { Context } from 'android.content';
    import { Bundle } from 'android.os';
    import { CharSequence } from 'java.lang';
    import { KeyEvent, View } from 'android.view';

    export class Activity extends Context {
        onKeyDown(keyCode: number, event: KeyEvent): boolean;
        protected onCreate(savedInstanceState: Bundle | null): void;
        setContentView(view: View): void;
        setTitle(title: string): void;
        get title(): CharSequence;
        set title(value: string);
    }
}

declare module 'java.lang' {
    export class CharSequence {
        length(): number;
        toString(): string;
    }
    export class Integer {
        static readonly MAX_VALUE: number;
        static readonly MIN_VALUE: number;
        static parseInt(s: string): number;
        static toHexString(i: number): string;
    }
    export class StringBuilder {
        constructor();
        append(value: string | number | boolean): StringBuilder;
        toString(): string;
    }
}
