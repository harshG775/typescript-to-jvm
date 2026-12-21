import { describe, expect, it } from 'vite-plus/test';
import { compileSourceToHir } from '../../src/frontend/compile-file.ts';
import { builtinResolver } from '../../src/frontend/builtin-classes.ts';
import type { LirFunction, LirProgram, LirStmt } from '../../src/middle/lir.ts';
import { lowerHirToLir } from '../../src/middle/lower-hir-to-lir.ts';

const OBJECT = 'Ljava/lang/Object;';
const STRING = 'Ljava/lang/String;';

function lower(source: string): LirProgram {
    const hir = compileSourceToHir(source, { classes: builtinResolver(), fileName: 'test.ts' });
    return lowerHirToLir(hir, { className: 'app/Main' });
}

function only(source: string): LirFunction {
    const { functions } = lower(source);
    expect(functions).toHaveLength(1);
    return functions[0]!;
}

function stmts(fn: LirFunction): LirStmt[] {
    if (fn.body.k !== 'block') throw new Error('body is not a block');
    return fn.body.stmts;
}

describe('HIR -> LIR', () => {
    it('computes descriptors and lowers arithmetic', () => {
        const fn = only('function add(a:number,b:number):number{return a+b;}');
        expect(fn.descriptor).toBe('(DD)D');
        expect(fn.params).toEqual([
            { name: 'a', desc: 'D', slot: 0 },
            { name: 'b', desc: 'D', slot: 2 },
        ]);
        expect(stmts(fn)).toEqual([
            {
                k: 'return',
                value: {
                    k: 'dbin',
                    op: 'add',
                    left: { k: 'load', slot: 0, desc: 'D' },
                    right: { k: 'load', slot: 2, desc: 'D' },
                    desc: 'D',
                },
            },
        ]);
    });

    it('maps string, boolean, void and Object in descriptors', () => {
        expect(only('function f(s:string,b:boolean,x:any):void{}').descriptor).toBe(`(${STRING}Z${OBJECT})V`);
    });

    it('flattens string concatenation into one chain', () => {
        const fn = only('function f(s:string,n:number):string{return s+n+"!";}');
        expect(stmts(fn)).toMatchObject([
            {
                k: 'return',
                value: {
                    k: 'concat',
                    parts: [
                        { k: 'load', slot: 0, desc: STRING },
                        { k: 'load', slot: 1, desc: 'D' },
                        { k: 'sconst', value: '!' },
                    ],
                },
            },
        ]);
    });

    it('does not treat number + number as concat', () => {
        const fn = only('function f(a:number):string{return 1+2+"x"+a;}');
        const [ret] = stmts(fn);
        expect(ret).toMatchObject({
            value: { k: 'concat', parts: [{ k: 'dbin', op: 'add' }, { k: 'sconst' }, { k: 'load' }] },
        });
    });

    it('boxes primitives when widening to Object', () => {
        const ret = stmts(only('function f(x:number):any{return x;}'))[0];
        expect(ret).toMatchObject({
            k: 'return',
            value: { k: 'box', operand: { k: 'load', desc: 'D' }, desc: OBJECT },
        });

        const decl = stmts(only('function f():void{ let x:any = true; }'))[0];
        expect(decl).toMatchObject({ k: 'store', desc: OBJECT, value: { k: 'box', operand: { k: 'bconst' } } });
    });

    it('does not box strings widened to Object', () => {
        const ret = stmts(only('function f(s:string):any{return s;}'))[0];
        expect(ret).toMatchObject({ k: 'return', value: { k: 'load', desc: STRING } });
    });

    it('boxes call arguments and conditional branches', () => {
        const { functions } = lower(
            'function g(x:any):void{} function f(c:boolean):void{ g(1); const v = c ? 1 : "s"; }',
        );
        const body = stmts(functions[1]!);
        expect(body[0]).toMatchObject({
            k: 'expr',
            expr: { k: 'call', owner: 'app/Main', name: 'g', descriptor: `(${OBJECT})V`, args: [{ k: 'box' }] },
        });
        expect(body[1]).toMatchObject({
            k: 'store',
            value: { k: 'cond', desc: OBJECT, then: { k: 'box' }, else_: { k: 'sconst' } },
        });
    });

    it('resolves foreign calls with owner and descriptor', () => {
        const fn = only('function f(x:number):number{return Math.max(x, 1);}');
        expect(stmts(fn)).toMatchObject([
            { k: 'return', value: { k: 'call', owner: 'java/lang/Math', name: 'max', descriptor: '(DD)D', desc: 'D' } },
        ]);
    });

    it('keeps the real JVM descriptor for Log (int); a discarded result is not converted', () => {
        const fn = only(`import { Log } from 'android.util'; function f():void{ Log.d("t", "m"); }`);
        expect(stmts(fn)).toMatchObject([
            {
                k: 'expr',
                expr: {
                    k: 'call',
                    owner: 'android/util/Log',
                    name: 'd',
                    descriptor: `(${STRING}${STRING})I`,
                    desc: 'I',
                },
            },
        ]);
    });

    it('supports forward references between functions', () => {
        const { functions } = lower('function a():number{return b(1);} function b(x:number):number{return x;}');
        expect(stmts(functions[0]!)).toMatchObject([
            { k: 'return', value: { k: 'call', owner: 'app/Main', name: 'b', descriptor: '(D)D' } },
        ]);
    });

    it('lowers comparisons, string equality and short-circuit operators', () => {
        const fn = only('function f(a:number,s:string,t:string):boolean{ return (a<1 && s==t) || s!==t; }');
        expect(stmts(fn)).toMatchObject([
            {
                k: 'return',
                value: {
                    k: 'or',
                    left: { k: 'and', left: { k: 'dcmp', op: '<' }, right: { k: 'scmp', negate: false } },
                    right: { k: 'scmp', negate: true },
                },
            },
        ]);
    });

    it('turns assignment statements into stores but keeps assignment values', () => {
        const fn = only('function f():number{ let x = 0; let y = 0; x = 1; y = x = 2; return y; }');
        const body = stmts(fn);
        expect(body[2]).toMatchObject({ k: 'store', slot: 0, value: { k: 'dconst', value: 1 } });
        expect(body[3]).toMatchObject({ k: 'store', slot: 2, value: { k: 'store', slot: 0, desc: 'D' } });
    });

    it('default-initializes declarations without an initializer', () => {
        const fn = only('function f():void{ let a:number; let b:boolean; let s:string; }');
        expect(stmts(fn)).toMatchObject([
            { k: 'store', slot: 0, value: { k: 'dconst', value: 0 } },
            { k: 'store', slot: 2, value: { k: 'bconst', value: false } },
            { k: 'store', slot: 3, value: { k: 'null' } },
        ]);
    });

    it('wraps thrown strings in an exception and casts rethrown errors', () => {
        expect(stmts(only('function f():void{ throw "boom"; }'))).toMatchObject([
            { k: 'throw', expr: { k: 'new-exception', message: { k: 'sconst', value: 'boom' } } },
        ]);
        const tryStmt = stmts(only('function f():void{ try { } catch (e) { throw e; } }'))[0];
        expect(tryStmt).toMatchObject({
            k: 'try',
            catch_: {
                slot: 0,
                body: { k: 'block', stmts: [{ k: 'throw', expr: { k: 'checkcast', cls: 'java/lang/Throwable' } }] },
            },
        });
    });

    it('lowers try/catch/finally, with an unused catch variable as a null slot', () => {
        const fn = only('function f():void{ try { } catch { } finally { } }');
        expect(stmts(fn)).toMatchObject([{ k: 'try', catch_: { slot: null }, finally_: { k: 'block' } }]);
    });

    it('lowers if/while and void returns', () => {
        const fn = only('function f(n:number):void{ while (n > 0) { n = n - 1; } if (n == 0) return; }');
        expect(stmts(fn)).toMatchObject([
            { k: 'while', cond: { k: 'dcmp', op: '>' }, body: { k: 'block', stmts: [{ k: 'store', slot: 0 }] } },
            { k: 'if', cond: { k: 'dcmp', op: '==' }, then: { k: 'return', value: null }, else_: null },
        ]);
    });
});

describe('HIR -> LIR: classes', () => {
    const COUNTER =
        'class Counter { count: number = 0; label: string = "c"; inc(by: number): number { this.count = this.count + by; return this.count; } }';

    it('lowers a class with fields, a constructor that calls super first, and instance methods', () => {
        const { classes } = lower(COUNTER);
        const c = classes[0]!;
        expect(c.name).toBe('Counter');
        expect(c.fields).toEqual([
            { name: 'count', desc: 'D' },
            { name: 'label', desc: STRING },
        ]);

        expect(c.ctor.name).toBe('<init>');
        expect(c.ctor.descriptor).toBe('()V');
        const body = c.ctor.body;
        expect(body).toMatchObject({
            k: 'block',
            stmts: [
                {
                    k: 'expr',
                    expr: {
                        k: 'invoke',
                        kind: 'special',
                        owner: 'java/lang/Object',
                        name: '<init>',
                        descriptor: '()V',
                    },
                },
                {
                    k: 'block',
                    stmts: [{ k: 'putfield', name: 'count' }, { k: 'putfield', name: 'label' }, { k: 'block' }],
                },
            ],
        });

        const inc = c.methods[0]!;
        expect(inc.descriptor).toBe('(D)D');
        expect(inc.params).toEqual([{ name: 'by', desc: 'D', slot: 1 }]);
    });

    it('turns field assignment statements into putfield and keeps assignment values', () => {
        const { classes } = lower(`${COUNTER} function f(c: Counter): number { c.count = 1; return c.count = 2; }`);
        expect(classes).toHaveLength(1);
        const fn = lower(`${COUNTER} function f(c: Counter): number { c.count = 1; return c.count = 2; }`)
            .functions[0]!;
        expect(stmts(fn)).toMatchObject([
            {
                k: 'putfield',
                owner: 'Counter',
                name: 'count',
                desc: 'D',
                object: { k: 'load', slot: 0, desc: 'LCounter;' },
            },
            { k: 'return', value: { k: 'putfield', owner: 'Counter', name: 'count', desc: 'D' } },
        ]);
    });

    it('lowers new and method calls with descriptors, boxing arguments to Object', () => {
        const src = `class A { constructor(x: any) {} m(y: any): void {} }
            function f(): void { const a = new A(1); a.m("s"); }`;
        const fn = lower(src).functions[0]!;
        expect(stmts(fn)).toMatchObject([
            { k: 'store', value: { k: 'new', cls: 'A', descriptor: `(${OBJECT})V`, args: [{ k: 'box' }] } },
            {
                k: 'expr',
                expr: {
                    k: 'invoke',
                    kind: 'virtual',
                    owner: 'A',
                    name: 'm',
                    descriptor: `(${OBJECT})V`,
                    args: [{ k: 'sconst' }],
                },
            },
        ]);
    });

    it('does not box a class instance widened to Object', () => {
        const fn = lower('class A {} function f(a: A): any { return a; }').functions[0]!;
        expect(stmts(fn)).toMatchObject([{ k: 'return', value: { k: 'load', desc: 'LA;' } }]);
    });
});

describe('HIR -> LIR: Android classes', () => {
    const IMPORTS = `import { Activity } from 'android.app'; import { Bundle } from 'android.os';
        import { TextView } from 'android.widget'; import { Log } from 'android.util';`;

    it('converts a number to the JVM float parameter, and the int result of Log.d back to a number', () => {
        const fn = lower(`${IMPORTS} function f(tv: TextView): number { tv.setTextSize(20); return Log.d("a", "b"); }`)
            .functions[0]!;
        expect(stmts(fn)).toMatchObject([
            {
                k: 'expr',
                expr: {
                    k: 'invoke',
                    kind: 'virtual',
                    owner: 'android/widget/TextView',
                    descriptor: '(F)V',
                    args: [{ k: 'convert', desc: 'F', operand: { k: 'dconst', value: 20 } }],
                },
            },
            { k: 'return', value: { k: 'convert', desc: 'D', operand: { k: 'call', desc: 'I', name: 'd' } } },
        ]);
    });

    it('emits a constructor that calls the superclass constructor first, and keeps the superclass name', () => {
        const { classes } = lower(`${IMPORTS} class S extends Activity { onCreate(b: Bundle | null): void {} }`);
        const c = classes[0]!;
        expect(c.superName).toBe('android/app/Activity');
        expect(c.ctor.body).toMatchObject({
            k: 'block',
            stmts: [
                { k: 'expr', expr: { k: 'invoke', kind: 'special', owner: 'android/app/Activity', descriptor: '()V' } },
                { k: 'block' },
            ],
        });
        expect(c.methods[0]!.descriptor).toBe('(Landroid/os/Bundle;)V');
    });

    it('uses invokeinterface for interface receivers, converting the int result', () => {
        const fn = lower(
            "import { CharSequence } from 'java.lang'; function f(c: CharSequence): number { return c.length(); }",
        ).functions[0]!;
        expect(fn.params[0]!.desc).toBe('Ljava/lang/CharSequence;');
        expect(stmts(fn)).toMatchObject([
            {
                k: 'return',
                value: {
                    k: 'convert',
                    desc: 'D',
                    operand: { k: 'invoke', kind: 'interface', owner: 'java/lang/CharSequence', descriptor: '()I' },
                },
            },
        ]);
    });
});

describe('HIR -> LIR: fields of existing classes', () => {
    it('converts an int static constant to a number', () => {
        const fn = lower("import { View } from 'android.view'; function f(): number { return View.GONE; }")
            .functions[0]!;
        expect(stmts(fn)).toMatchObject([
            {
                k: 'return',
                value: {
                    k: 'convert',
                    desc: 'D',
                    operand: { k: 'getstatic', owner: 'android/view/View', name: 'GONE', desc: 'I' },
                },
            },
        ]);
    });

    it('converts on int instance fields: number to int on write, int to number on read', () => {
        const fn = lower("import { Point } from 'java.awt'; function f(p: Point): number { p.x = 3; return p.y; }")
            .functions[0]!;
        expect(stmts(fn)).toMatchObject([
            { k: 'putfield', owner: 'java/awt/Point', name: 'x', desc: 'I', value: { k: 'convert', desc: 'I' } },
            { k: 'return', value: { k: 'convert', desc: 'D', operand: { k: 'getfield', name: 'y', desc: 'I' } } },
        ]);
    });
});

describe('HIR -> LIR: bridge methods', () => {
    it('adds a method with the inherited descriptor that converts int to number and calls the TS method', () => {
        const src = `import { Activity } from 'android.app'; import { KeyEvent } from 'android.view';
            class S extends Activity { onKeyDown(code: number, e: KeyEvent): boolean { return true; } }`;
        const { methods } = lower(src).classes[0]!;
        expect(methods.map((m) => m.descriptor)).toEqual([
            '(DLandroid/view/KeyEvent;)Z',
            '(ILandroid/view/KeyEvent;)Z',
        ]);
        const bridge = methods[1]!;
        expect(bridge.name).toBe('onKeyDown');
        expect(bridge.params).toEqual([
            { name: 'p0', desc: 'I', slot: 1 },
            { name: 'p1', desc: 'Landroid/view/KeyEvent;', slot: 2 },
        ]);
        expect(bridge.body).toMatchObject({
            k: 'return',
            value: {
                k: 'invoke',
                kind: 'virtual',
                owner: 'S',
                descriptor: '(DLandroid/view/KeyEvent;)Z',
                args: [
                    { k: 'convert', desc: 'D', operand: { k: 'load', slot: 1, desc: 'I' } },
                    { k: 'load', slot: 2 },
                ],
            },
        });
    });
});
