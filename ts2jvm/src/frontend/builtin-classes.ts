import {
    fieldFromDescriptor,
    methodFromDescriptor,
    type ClassResolver,
    type ForeignClass,
    type ForeignField,
    type ForeignMethod,
} from './type-registry.ts';

/**
 * A tiny hand-written class table. It is the fallback when no Android SDK is found, and what the front-end
 * tests use so they don't depend on one. Real compiles read android.jar instead (see android/jar.ts).
 * Method strings are `[static ]name(descriptor)`; field strings are `[static ]name:descriptor`.
 */
interface Spec {
    super?: string;
    interfaces?: string[];
    interface?: true;
    ctors?: string[];
    methods?: string[];
    fields?: string[];
}

const STR = 'Ljava/lang/String;';
const CHARS = 'Ljava/lang/CharSequence;';

const SPECS: Record<string, Spec> = {
    'java/lang/Object': { ctors: ['()V'] },
    'java/lang/CharSequence': { interface: true, super: 'java/lang/Object', methods: ['length()I'] },
    'java/lang/String': { super: 'java/lang/Object', interfaces: ['java/lang/CharSequence'] },
    'java/lang/Integer': {
        super: 'java/lang/Object',
        methods: [`static parseInt(${STR})I`],
        fields: ['static MAX_VALUE:I', 'static MIN_VALUE:I'],
    },
    // java.awt.Point has public int fields and runs on a desktop JVM, so tests can exercise Java instance fields.
    'java/lang/Thread': {
        super: 'java/lang/Object',
        ctors: ['()V'],
        methods: [
            `getName()${STR}`,
            `setName(${STR})V`,
            'getPriority()I',
            'setPriority(I)V',
            'isDaemon()Z',
            'setDaemon(Z)V',
            'getId()J',
        ],
    },
    'java/awt/Point': { super: 'java/lang/Object', ctors: ['(II)V'], fields: ['x:I', 'y:I'] },
    'java/lang/Math': {
        super: 'java/lang/Object',
        fields: ['static PI:D'],
        methods: [
            'static abs(D)D',
            'static floor(D)D',
            'static ceil(D)D',
            'static sqrt(D)D',
            'static random()D',
            'static min(DD)D',
            'static max(DD)D',
            'static abs(I)I',
        ],
    },
    'android/util/Log': {
        super: 'java/lang/Object',
        methods: ['d', 'e', 'i', 'w'].map((n) => `static ${n}(${STR}${STR})I`),
    },
    'android/os/Bundle': { super: 'java/lang/Object', ctors: ['()V'] },
    'android/content/Context': { super: 'java/lang/Object' },
    'android/view/View': {
        super: 'java/lang/Object',
        ctors: ['(Landroid/content/Context;)V'],
        methods: ['setId(I)V'],
        fields: ['static VISIBLE:I', 'static INVISIBLE:I', 'static GONE:I'],
    },
    'android/widget/TextView': {
        super: 'android/view/View',
        ctors: ['(Landroid/content/Context;)V'],
        methods: [`setText(${CHARS})V`, 'setTextSize(F)V', `getText()${CHARS}`],
    },
    'android/view/KeyEvent': { super: 'java/lang/Object', methods: ['getKeyCode()I'] },
    // Abstract classes with int/long methods that run on a desktop JVM, for the override-bridge tests.
    'java/io/InputStream': { super: 'java/lang/Object', ctors: ['()V'], methods: ['read()I', 'skip(J)J'] },
    'java/io/ByteArrayOutputStream': { super: 'java/lang/Object', ctors: ['()V'], methods: ['write(I)V', 'size()I'] },
    'android/app/Activity': {
        super: 'android/content/Context',
        ctors: ['()V'],
        methods: [
            'onCreate(Landroid/os/Bundle;)V',
            'setContentView(Landroid/view/View;)V',
            `setTitle(${CHARS})V`,
            'onKeyDown(ILandroid/view/KeyEvent;)Z',
        ],
    },
};

function parse(spec: string): ForeignMethod {
    const isStatic = spec.startsWith('static ');
    const body = isStatic ? spec.slice('static '.length) : spec;
    const open = body.indexOf('(');
    const m = methodFromDescriptor(body.slice(0, open), body.slice(open), isStatic);
    if (!m) throw new Error(`bad builtin method spec '${spec}'`);
    return m;
}

function parseField(spec: string): ForeignField {
    const isStatic = spec.startsWith('static ');
    const [name, descriptor] = (isStatic ? spec.slice('static '.length) : spec).split(':');
    const f = fieldFromDescriptor(name!, descriptor!, isStatic);
    if (!f) throw new Error(`bad builtin field spec '${spec}'`);
    return f;
}

export function builtinResolver(): ClassResolver {
    const cache = new Map<string, ForeignClass>();
    return {
        lookup(name) {
            const hit = cache.get(name);
            if (hit) return hit;
            const spec = SPECS[name];
            if (!spec) return undefined;
            const cls: ForeignClass = {
                name,
                superName: spec.super ?? null,
                interfaces: spec.interfaces ?? [],
                isInterface: spec.interface === true,
                ctors: (spec.ctors ?? []).map((c) => ({ ...parse(`<init>${c}`), isStatic: false })),
                methods: (spec.methods ?? []).map(parse),
                fields: (spec.fields ?? []).map(parseField),
            };
            cache.set(name, cls);
            return cls;
        },
    };
}

/** Tries each resolver in order. */
export function chainResolvers(...resolvers: ClassResolver[]): ClassResolver {
    return { lookup: (name) => resolvers.map((r) => r.lookup(name)).find((c) => c !== undefined) };
}
