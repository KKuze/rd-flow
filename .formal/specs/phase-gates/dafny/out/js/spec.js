// Dafny program spec.dfy compiled into JavaScript
// Copyright by the contributors to the Dafny Project
// SPDX-License-Identifier: MIT

const BigNumber = require('bignumber.js');
BigNumber.config({ MODULO_MODE: BigNumber.EUCLID })
let _dafny = (function() {
  let $module = {};
  $module.areEqual = function(a, b) {
    if (typeof a === 'string' && b instanceof _dafny.Seq) {
      // Seq.equals(string) works as expected,
      // and the catch-all else block handles that direction.
      // But the opposite direction doesn't work; handle it here.
      return b.equals(a);
    } else if (typeof a === 'number' && BigNumber.isBigNumber(b)) {
      // This conditional would be correct even without the `typeof a` part,
      // but in most cases it's probably faster to short-circuit on a `typeof`
      // than to call `isBigNumber`. (But it remains to properly test this.)
      return b.isEqualTo(a);
    } else if (typeof a !== 'object' || a === null || b === null) {
      return a === b;
    } else if (BigNumber.isBigNumber(a)) {
      return a.isEqualTo(b);
    } else if (a._tname !== undefined || (Array.isArray(a) && a.constructor.name == "Array")) {
      return a === b;  // pointer equality
    } else {
      return a.equals(b);  // value-type equality
    }
  }
  $module.toString = function(a) {
    if (a === null) {
      return "null";
    } else if (typeof a === "number") {
      return a.toFixed();
    } else if (BigNumber.isBigNumber(a)) {
      return a.toFixed();
    } else if (a._tname !== undefined) {
      return a._tname;
    } else {
      return a.toString();
    }
  }
  $module.escapeCharacter = function(cp) {
    let s = String.fromCodePoint(cp.value)
    switch (s) {
      case '\n': return "\\n";
      case '\r': return "\\r";
      case '\t': return "\\t";
      case '\0': return "\\0";
      case '\'': return "\\'";
      case '\"': return "\\\"";
      case '\\': return "\\\\";
      default: return s;
    };
  }
  $module.NewObject = function() {
    return { _tname: "object" };
  }
  $module.InstanceOfTrait = function(obj, trait) {
    return obj._parentTraits !== undefined && obj._parentTraits().includes(trait);
  }
  $module.Rtd_bool = class {
    static get Default() { return false; }
  }
  $module.Rtd_char = class {
    static get Default() { return 'D'; }  // See CharType.DefaultValue in Dafny source code
  }
  $module.Rtd_codepoint = class {
    static get Default() { return new _dafny.CodePoint('D'.codePointAt(0)); }
  }
  $module.Rtd_int = class {
    static get Default() { return BigNumber(0); }
  }
  $module.Rtd_number = class {
    static get Default() { return 0; }
  }
  $module.Rtd_ref = class {
    static get Default() { return null; }
  }
  $module.Rtd_array = class {
    static get Default() { return []; }
  }
  $module.ZERO = new BigNumber(0);
  $module.ONE = new BigNumber(1);
  $module.NUMBER_LIMIT = new BigNumber(0x20).multipliedBy(0x1000000000000);  // 2^53
  $module.Tuple = class Tuple extends Array {
    constructor(...elems) {
      super(...elems);
    }
    toString() {
      return "(" + arrayElementsToString(this) + ")";
    }
    equals(other) {
      if (this === other) {
        return true;
      }
      for (let i = 0; i < this.length; i++) {
        if (!_dafny.areEqual(this[i], other[i])) {
          return false;
        }
      }
      return true;
    }
    static Default(...values) {
      return Tuple.of(...values);
    }
    static Rtd(...rtdArgs) {
      return {
        Default: Tuple.from(rtdArgs, rtd => rtd.Default)
      };
    }
  }
  $module.Set = class Set extends Array {
    constructor() {
      super();
    }
    static get Default() {
      return Set.Empty;
    }
    toString() {
      return "{" + arrayElementsToString(this) + "}";
    }
    static get Empty() {
      if (this._empty === undefined) {
        this._empty = new Set();
      }
      return this._empty;
    }
    static fromElements(...elmts) {
      let s = new Set();
      for (let k of elmts) {
        s.add(k);
      }
      return s;
    }
    contains(k) {
      for (let i = 0; i < this.length; i++) {
        if (_dafny.areEqual(this[i], k)) {
          return true;
        }
      }
      return false;
    }
    add(k) {  // mutates the Set; use only during construction
      if (!this.contains(k)) {
        this.push(k);
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.length !== other.length) {
        return false;
      }
      for (let e of this) {
        if (!other.contains(e)) {
          return false;
        }
      }
      return true;
    }
    get Elements() {
      return this;
    }
    Union(that) {
      if (this.length === 0) {
        return that;
      } else if (that.length === 0) {
        return this;
      } else {
        let s = Set.of(...this);
        for (let k of that) {
          s.add(k);
        }
        return s;
      }
    }
    Intersect(that) {
      if (this.length === 0) {
        return this;
      } else if (that.length === 0) {
        return that;
      } else {
        let s = new Set();
        for (let k of this) {
          if (that.contains(k)) {
            s.push(k);
          }
        }
        return s;
      }
    }
    Difference(that) {
      if (this.length == 0 || that.length == 0) {
        return this;
      } else {
        let s = new Set();
        for (let k of this) {
          if (!that.contains(k)) {
            s.push(k);
          }
        }
        return s;
      }
    }
    IsDisjointFrom(that) {
      for (let k of this) {
        if (that.contains(k)) {
          return false;
        }
      }
      return true;
    }
    IsSubsetOf(that) {
      if (that.length < this.length) {
        return false;
      }
      for (let k of this) {
        if (!that.contains(k)) {
          return false;
        }
      }
      return true;
    }
    IsProperSubsetOf(that) {
      if (that.length <= this.length) {
        return false;
      }
      for (let k of this) {
        if (!that.contains(k)) {
          return false;
        }
      }
      return true;
    }
    get AllSubsets() {
      return this.AllSubsets_();
    }
    *AllSubsets_() {
      // Start by putting all set elements into a list, but don't include null
      let elmts = Array.of(...this);
      let n = elmts.length;
      let which = new Array(n);
      which.fill(false);
      let a = [];
      while (true) {
        yield Set.of(...a);
        // "add 1" to "which", as if doing a carry chain.  For every digit changed, change the membership of the corresponding element in "a".
        let i = 0;
        for (; i < n && which[i]; i++) {
          which[i] = false;
          // remove elmts[i] from a
          for (let j = 0; j < a.length; j++) {
            if (_dafny.areEqual(a[j], elmts[i])) {
              // move the last element of a into slot j
              a[j] = a[-1];
              a.pop();
              break;
            }
          }
        }
        if (i === n) {
          // we have cycled through all the subsets
          break;
        }
        which[i] = true;
        a.push(elmts[i]);
      }
    }
  }
  $module.MultiSet = class MultiSet extends Array {
    constructor() {
      super();
    }
    static get Default() {
      return MultiSet.Empty;
    }
    toString() {
      let s = "multiset{";
      let sep = "";
      for (let e of this) {
        let [k, n] = e;
        let ks = _dafny.toString(k);
        while (!n.isZero()) {
          n = n.minus(1);
          s += sep + ks;
          sep = ", ";
        }
      }
      s += "}";
      return s;
    }
    static get Empty() {
      if (this._empty === undefined) {
        this._empty = new MultiSet();
      }
      return this._empty;
    }
    static fromElements(...elmts) {
      let s = new MultiSet();
      for (let e of elmts) {
        s.add(e, _dafny.ONE);
      }
      return s;
    }
    static FromArray(arr) {
      let s = new MultiSet();
      for (let e of arr) {
        s.add(e, _dafny.ONE);
      }
      return s;
    }
    cardinality() {
      let c = _dafny.ZERO;
      for (let e of this) {
        let [k, n] = e;
        c = c.plus(n);
      }
      return c;
    }
    clone() {
      let s = new MultiSet();
      for (let e of this) {
        let [k, n] = e;
        s.push([k, n]);  // make sure to create a new array [k, n] here
      }
      return s;
    }
    findIndex(k) {
      for (let i = 0; i < this.length; i++) {
        if (_dafny.areEqual(this[i][0], k)) {
          return i;
        }
      }
      return this.length;
    }
    get(k) {
      let i = this.findIndex(k);
      if (i === this.length) {
        return _dafny.ZERO;
      } else {
        return this[i][1];
      }
    }
    contains(k) {
      return !this.get(k).isZero();
    }
    add(k, n) {
      let i = this.findIndex(k);
      if (i === this.length) {
        this.push([k, n]);
      } else {
        let m = this[i][1];
        this[i] = [k, m.plus(n)];
      }
    }
    update(k, n) {
      let i = this.findIndex(k);
      if (i < this.length && this[i][1].isEqualTo(n)) {
        return this;
      } else if (i === this.length && n.isZero()) {
        return this;
      } else if (i === this.length) {
        let m = this.slice();
        m.push([k, n]);
        return m;
      } else {
        let m = this.slice();
        m[i] = [k, n];
        return m;
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      }
      for (let e of this) {
        let [k, n] = e;
        let m = other.get(k);
        if (!n.isEqualTo(m)) {
          return false;
        }
      }
      return this.cardinality().isEqualTo(other.cardinality());
    }
    get Elements() {
      return this.Elements_();
    }
    *Elements_() {
      for (let i = 0; i < this.length; i++) {
        let [k, n] = this[i];
        while (!n.isZero()) {
          yield k;
          n = n.minus(1);
        }
      }
    }
    get UniqueElements() {
      return this.UniqueElements_();
    }
    *UniqueElements_() {
      for (let e of this) {
        let [k, n] = e;
        if (!n.isZero()) {
          yield k;
        }
      }
    }
    Union(that) {
      if (this.length === 0) {
        return that;
      } else if (that.length === 0) {
        return this;
      } else {
        let s = this.clone();
        for (let e of that) {
          let [k, n] = e;
          s.add(k, n);
        }
        return s;
      }
    }
    Intersect(that) {
      if (this.length === 0) {
        return this;
      } else if (that.length === 0) {
        return that;
      } else {
        let s = new MultiSet();
        for (let e of this) {
          let [k, n] = e;
          let m = that.get(k);
          if (!m.isZero()) {
            s.push([k, m.isLessThan(n) ? m : n]);
          }
        }
        return s;
      }
    }
    Difference(that) {
      if (this.length === 0 || that.length === 0) {
        return this;
      } else {
        let s = new MultiSet();
        for (let e of this) {
          let [k, n] = e;
          let d = n.minus(that.get(k));
          if (d.isGreaterThan(0)) {
            s.push([k, d]);
          }
        }
        return s;
      }
    }
    IsDisjointFrom(that) {
      let intersection = this.Intersect(that);
      return intersection.cardinality().isZero();
    }
    IsSubsetOf(that) {
      for (let e of this) {
        let [k, n] = e;
        let m = that.get(k);
        if (!n.isLessThanOrEqualTo(m)) {
          return false;
        }
      }
      return true;
    }
    IsProperSubsetOf(that) {
      return this.IsSubsetOf(that) && this.cardinality().isLessThan(that.cardinality());
    }
  }
  $module.CodePoint = class CodePoint {
    constructor(value) {
      this.value = value
    }
    equals(other) {
      if (this === other) {
        return true;
      }
      return this.value === other.value
    }
    isLessThan(other) {
      return this.value < other.value
    }
    isLessThanOrEqual(other) {
      return this.value <= other.value
    }
    toString() {
      return "'" + $module.escapeCharacter(this) + "'";
    }
    static isCodePoint(i) {
      return (
        (_dafny.ZERO.isLessThanOrEqualTo(i) && i.isLessThan(new BigNumber(0xD800))) ||
        (new BigNumber(0xE000).isLessThanOrEqualTo(i) && i.isLessThan(new BigNumber(0x11_0000))))
    }
  }
  $module.Seq = class Seq extends Array {
    constructor(...elems) {
      super(...elems);
    }
    static get Default() {
      return Seq.of();
    }
    static Create(n, init) {
      return Seq.from({length: n}, (_, i) => init(new BigNumber(i)));
    }
    static UnicodeFromString(s) {
      return new Seq(...([...s].map(c => new _dafny.CodePoint(c.codePointAt(0)))))
    }
    toString() {
      return "[" + arrayElementsToString(this) + "]";
    }
    toVerbatimString(asLiteral) {
      if (asLiteral) {
        return '"' + this.map(c => _dafny.escapeCharacter(c)).join("") + '"';
      } else {
        return this.map(c => String.fromCodePoint(c.value)).join("");
      }
    }
    static update(s, i, v) {
      if (typeof s === "string") {
        let p = s.slice(0, i);
        let q = s.slice(i.toNumber() + 1);
        return p.concat(v, q);
      } else {
        let t = s.slice();
        t[i] = v;
        return t;
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.length !== other.length) {
        return false;
      }
      for (let i = 0; i < this.length; i++) {
        if (!_dafny.areEqual(this[i], other[i])) {
          return false;
        }
      }
      return true;
    }
    static contains(s, k) {
      if (typeof s === "string") {
        return s.includes(k);
      } else {
        for (let x of s) {
          if (_dafny.areEqual(x, k)) {
            return true;
          }
        }
        return false;
      }
    }
    get Elements() {
      return this;
    }
    get UniqueElements() {
      return _dafny.Set.fromElements(...this);
    }
    static Concat(a, b) {
      if (typeof a === "string" || typeof b === "string") {
        // string concatenation, so make sure both operands are strings before concatenating
        if (typeof a !== "string") {
          // a must be a Seq
          a = a.join("");
        }
        if (typeof b !== "string") {
          // b must be a Seq
          b = b.join("");
        }
        return a + b;
      } else {
        // ordinary concatenation
        let r = Seq.of(...a);
        r.push(...b);
        return r;
      }
    }
    static JoinIfPossible(x) {
      try { return x.join(""); } catch(_error) { return x; }
    }
    static IsPrefixOf(a, b) {
      if (b.length < a.length) {
        return false;
      }
      for (let i = 0; i < a.length; i++) {
        if (!_dafny.areEqual(a[i], b[i])) {
          return false;
        }
      }
      return true;
    }
    static IsProperPrefixOf(a, b) {
      if (b.length <= a.length) {
        return false;
      }
      for (let i = 0; i < a.length; i++) {
        if (!_dafny.areEqual(a[i], b[i])) {
          return false;
        }
      }
      return true;
    }
  }
  $module.Map = class Map extends Array {
    constructor() {
      super();
    }
    static get Default() {
      return Map.of();
    }
    toString() {
      return "map[" + this.map(maplet => _dafny.toString(maplet[0]) + " := " + _dafny.toString(maplet[1])).join(", ") + "]";
    }
    static get Empty() {
      if (this._empty === undefined) {
        this._empty = new Map();
      }
      return this._empty;
    }
    findIndex(k) {
      for (let i = 0; i < this.length; i++) {
        if (_dafny.areEqual(this[i][0], k)) {
          return i;
        }
      }
      return this.length;
    }
    get(k) {
      let i = this.findIndex(k);
      if (i === this.length) {
        return undefined;
      } else {
        return this[i][1];
      }
    }
    contains(k) {
      return this.findIndex(k) < this.length;
    }
    update(k, v) {
      let m = this.slice();
      m.updateUnsafe(k, v);
      return m;
    }
    // Similar to update, but make the modification in-place.
    // Meant to be used in the map constructor.
    updateUnsafe(k, v) {
      let m = this;
      let i = m.findIndex(k);
      m[i] = [k, v];
      return m;
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.length !== other.length) {
        return false;
      }
      for (let e of this) {
        let [k, v] = e;
        let w = other.get(k);
        if (w === undefined || !_dafny.areEqual(v, w)) {
          return false;
        }
      }
      return true;
    }
    get Keys() {
      let s = new _dafny.Set();
      for (let e of this) {
        let [k, v] = e;
        s.push(k);
      }
      return s;
    }
    get Values() {
      let s = new _dafny.Set();
      for (let e of this) {
        let [k, v] = e;
        s.add(v);
      }
      return s;
    }
    get Items() {
      let s = new _dafny.Set();
      for (let e of this) {
        let [k, v] = e;
        s.push(_dafny.Tuple.of(k, v));
      }
      return s;
    }
    Merge(that) {
      let m = that.slice();
      for (let e of this) {
        let [k, v] = e;
        let i = m.findIndex(k);
        if (i == m.length) {
          m[i] = [k, v];
        }
      }
      return m;
    }
    Subtract(keys) {
      if (this.length === 0 || keys.length === 0) {
        return this;
      }
      let m = new Map();
      for (let e of this) {
        let [k, v] = e;
        if (!keys.contains(k)) {
          m[m.length] = e;
        }
      }
      return m;
    }
  }
  $module.newArray = function(initValue, ...dims) {
    return { dims: dims, elmts: buildArray(initValue, ...dims) };
  }
  $module.BigOrdinal = class BigOrdinal {
    static get Default() {
      return _dafny.ZERO;
    }
    static IsLimit(ord) {
      return ord.isZero();
    }
    static IsSucc(ord) {
      return ord.isGreaterThan(0);
    }
    static Offset(ord) {
      return ord;
    }
    static IsNat(ord) {
      return true;  // at run time, every ORDINAL is a natural number
    }
  }
  $module.BigRational = class BigRational {
    static get ZERO() {
      if (this._zero === undefined) {
        this._zero = new BigRational(_dafny.ZERO);
      }
      return this._zero;
    }
    constructor (n, d) {
      // requires d === undefined || 1 <= d
      this.num = n;
      this.den = d === undefined ? _dafny.ONE : d;
      // invariant 1 <= den || (num == 0 && den == 0)
    }
    static get Default() {
      return _dafny.BigRational.ZERO;
    }
    // We need to deal with the special case `num == 0 && den == 0`, because
    // that's what C#'s default struct constructor will produce for BigRational. :(
    // To deal with it, we ignore `den` when `num` is 0.
    toString() {
      if (this.num.isZero() || this.den.isEqualTo(1)) {
        return this.num.toFixed() + ".0";
      }
      let answer = this.dividesAPowerOf10(this.den);
      if (answer !== undefined) {
        let n = this.num.multipliedBy(answer[0]);
        let log10 = answer[1];
        let sign, digits;
        if (this.num.isLessThan(0)) {
          sign = "-"; digits = n.negated().toFixed();
        } else {
          sign = ""; digits = n.toFixed();
        }
        if (log10 < digits.length) {
          let digitCount = digits.length - log10;
          return sign + digits.slice(0, digitCount) + "." + digits.slice(digitCount);
        } else {
          return sign + "0." + "0".repeat(log10 - digits.length) + digits;
        }
      } else {
        return "(" + this.num.toFixed() + ".0 / " + this.den.toFixed() + ".0)";
      }
    }
    isPowerOf10(x) {
      if (x.isZero()) {
        return undefined;
      }
      let log10 = 0;
      while (true) {  // invariant: x != 0 && x * 10^log10 == old(x)
        if (x.isEqualTo(1)) {
          return log10;
        } else if (x.mod(10).isZero()) {
          log10++;
          x = x.dividedToIntegerBy(10);
        } else {
          return undefined;
        }
      }
    }
    dividesAPowerOf10(i) {
      let factor = _dafny.ONE;
      let log10 = 0;
      if (i.isLessThanOrEqualTo(_dafny.ZERO)) {
        return undefined;
      }

      // invariant: 1 <= i && i * 10^log10 == factor * old(i)
      while (i.mod(10).isZero()) {
        i = i.dividedToIntegerBy(10);
       log10++;
      }

      while (i.mod(5).isZero()) {
        i = i.dividedToIntegerBy(5);
        factor = factor.multipliedBy(2);
        log10++;
      }
      while (i.mod(2).isZero()) {
        i = i.dividedToIntegerBy(2);
        factor = factor.multipliedBy(5);
        log10++;
      }

      if (i.isEqualTo(_dafny.ONE)) {
        return [factor, log10];
      } else {
        return undefined;
      }
    }
    toBigNumber() {
      if (this.num.isZero() || this.den.isEqualTo(1)) {
        return this.num;
      } else if (this.num.isGreaterThan(0)) {
        return this.num.dividedToIntegerBy(this.den);
      } else {
        return this.num.minus(this.den).plus(1).dividedToIntegerBy(this.den);
      }
    }
    isInteger() {
      return this.equals(new _dafny.BigRational(this.toBigNumber(), _dafny.ONE));
    }
    // Returns values such that aa/dd == a and bb/dd == b.
    normalize(b) {
      let a = this;
      let aa, bb, dd;
      if (a.num.isZero()) {
        aa = a.num;
        bb = b.num;
        dd = b.den;
      } else if (b.num.isZero()) {
        aa = a.num;
        dd = a.den;
        bb = b.num;
      } else {
        let gcd = BigNumberGcd(a.den, b.den);
        let xx = a.den.dividedToIntegerBy(gcd);
        let yy = b.den.dividedToIntegerBy(gcd);
        // We now have a == a.num / (xx * gcd) and b == b.num / (yy * gcd).
        aa = a.num.multipliedBy(yy);
        bb = b.num.multipliedBy(xx);
        dd = a.den.multipliedBy(yy);
      }
      return [aa, bb, dd];
    }
    compareTo(that) {
      // simple things first
      let asign = this.num.isZero() ? 0 : this.num.isLessThan(0) ? -1 : 1;
      let bsign = that.num.isZero() ? 0 : that.num.isLessThan(0) ? -1 : 1;
      if (asign < 0 && 0 <= bsign) {
        return -1;
      } else if (asign <= 0 && 0 < bsign) {
        return -1;
      } else if (bsign < 0 && 0 <= asign) {
        return 1;
      } else if (bsign <= 0 && 0 < asign) {
        return 1;
      }
      let [aa, bb, dd] = this.normalize(that);
      if (aa.isLessThan(bb)) {
        return -1;
      } else if (aa.isEqualTo(bb)){
        return 0;
      } else {
        return 1;
      }
    }
    equals(that) {
      return this.compareTo(that) === 0;
    }
    isLessThan(that) {
      return this.compareTo(that) < 0;
    }
    isAtMost(that) {
      return this.compareTo(that) <= 0;
    }
    plus(b) {
      let [aa, bb, dd] = this.normalize(b);
      return new BigRational(aa.plus(bb), dd);
    }
    minus(b) {
      let [aa, bb, dd] = this.normalize(b);
      return new BigRational(aa.minus(bb), dd);
    }
    negated() {
      return new BigRational(this.num.negated(), this.den);
    }
    multipliedBy(b) {
      return new BigRational(this.num.multipliedBy(b.num), this.den.multipliedBy(b.den));
    }
    dividedBy(b) {
      let a = this;
      // Compute the reciprocal of b
      let bReciprocal;
      if (b.num.isGreaterThan(0)) {
        bReciprocal = new BigRational(b.den, b.num);
      } else {
        // this is the case b.num < 0
        bReciprocal = new BigRational(b.den.negated(), b.num.negated());
      }
      return a.multipliedBy(bReciprocal);
    }
  }
  $module.EuclideanDivisionNumber = function(a, b) {
    if (0 <= a) {
      if (0 <= b) {
        // +a +b: a/b
        return Math.floor(a / b);
      } else {
        // +a -b: -(a/(-b))
        return -Math.floor(a / -b);
      }
    } else {
      if (0 <= b) {
        // -a +b: -((-a-1)/b) - 1
        return -Math.floor((-a-1) / b) - 1;
      } else {
        // -a -b: ((-a-1)/(-b)) + 1
        return Math.floor((-a-1) / -b) + 1;
      }
    }
  }
  $module.EuclideanDivision = function(a, b) {
    if (a.isGreaterThanOrEqualTo(0)) {
      if (b.isGreaterThanOrEqualTo(0)) {
        // +a +b: a/b
        return a.dividedToIntegerBy(b);
      } else {
        // +a -b: -(a/(-b))
        return a.dividedToIntegerBy(b.negated()).negated();
      }
    } else {
      if (b.isGreaterThanOrEqualTo(0)) {
        // -a +b: -((-a-1)/b) - 1
        return a.negated().minus(1).dividedToIntegerBy(b).negated().minus(1);
      } else {
        // -a -b: ((-a-1)/(-b)) + 1
        return a.negated().minus(1).dividedToIntegerBy(b.negated()).plus(1);
      }
    }
  }
  $module.EuclideanModuloNumber = function(a, b) {
    let bp = Math.abs(b);
    if (0 <= a) {
      // +a: a % bp
      return a % bp;
    } else {
      // c = ((-a) % bp)
      // -a: bp - c if c > 0
      // -a: 0 if c == 0
      let c = (-a) % bp;
      return c === 0 ? c : bp - c;
    }
  }
  $module.ShiftLeft = function(b, n) {
    return b.multipliedBy(new BigNumber(2).exponentiatedBy(n));
  }
  $module.ShiftRight = function(b, n) {
    return b.dividedToIntegerBy(new BigNumber(2).exponentiatedBy(n));
  }
  $module.RotateLeft = function(b, n, w) {  // truncate(b << n) | (b >> (w - n))
    let x = _dafny.ShiftLeft(b, n).mod(new BigNumber(2).exponentiatedBy(w));
    let y = _dafny.ShiftRight(b, w - n);
    return x.plus(y);
  }
  $module.RotateRight = function(b, n, w) {  // (b >> n) | truncate(b << (w - n))
    let x = _dafny.ShiftRight(b, n);
    let y = _dafny.ShiftLeft(b, w - n).mod(new BigNumber(2).exponentiatedBy(w));;
    return x.plus(y);
  }
  $module.BitwiseAnd = function(a, b) {
    let r = _dafny.ZERO;
    const m = _dafny.NUMBER_LIMIT;  // 2^53
    let h = _dafny.ONE;
    while (!a.isZero() && !b.isZero()) {
      let a0 = a.mod(m);
      let b0 = b.mod(m);
      r = r.plus(h.multipliedBy(a0 & b0));
      a = a.dividedToIntegerBy(m);
      b = b.dividedToIntegerBy(m);
      h = h.multipliedBy(m);
    }
    return r;
  }
  $module.BitwiseOr = function(a, b) {
    let r = _dafny.ZERO;
    const m = _dafny.NUMBER_LIMIT;  // 2^53
    let h = _dafny.ONE;
    while (!a.isZero() && !b.isZero()) {
      let a0 = a.mod(m);
      let b0 = b.mod(m);
      r = r.plus(h.multipliedBy(a0 | b0));
      a = a.dividedToIntegerBy(m);
      b = b.dividedToIntegerBy(m);
      h = h.multipliedBy(m);
    }
    r = r.plus(h.multipliedBy(a | b));
    return r;
  }
  $module.BitwiseXor = function(a, b) {
    let r = _dafny.ZERO;
    const m = _dafny.NUMBER_LIMIT;  // 2^53
    let h = _dafny.ONE;
    while (!a.isZero() && !b.isZero()) {
      let a0 = a.mod(m);
      let b0 = b.mod(m);
      r = r.plus(h.multipliedBy(a0 ^ b0));
      a = a.dividedToIntegerBy(m);
      b = b.dividedToIntegerBy(m);
      h = h.multipliedBy(m);
    }
    r = r.plus(h.multipliedBy(a | b));
    return r;
  }
  $module.BitwiseNot = function(a, bits) {
    let r = _dafny.ZERO;
    let h = _dafny.ONE;
    for (let i = 0; i < bits; i++) {
      let bit = a.mod(2);
      if (bit.isZero()) {
        r = r.plus(h);
      }
      a = a.dividedToIntegerBy(2);
      h = h.multipliedBy(2);
    }
    return r;
  }
  $module.Quantifier = function(vals, frall, pred) {
    for (let u of vals) {
      if (pred(u) !== frall) { return !frall; }
    }
    return frall;
  }
  $module.PlusChar = function(a, b) {
    return String.fromCharCode(a.charCodeAt(0) + b.charCodeAt(0));
  }
  $module.UnicodePlusChar = function(a, b) {
    return new _dafny.CodePoint(a.value + b.value);
  }
  $module.MinusChar = function(a, b) {
    return String.fromCharCode(a.charCodeAt(0) - b.charCodeAt(0));
  }
  $module.UnicodeMinusChar = function(a, b) {
    return new _dafny.CodePoint(a.value - b.value);
  }
  $module.AllBooleans = function*() {
    yield false;
    yield true;
  }
  $module.AllChars = function*() {
    for (let i = 0; i < 0x10000; i++) {
      yield String.fromCharCode(i);
    }
  }
  $module.AllUnicodeChars = function*() {
    for (let i = 0; i < 0xD800; i++) {
      yield new _dafny.CodePoint(i);
    }
    for (let i = 0xE0000; i < 0x110000; i++) {
      yield new _dafny.CodePoint(i);
    }
  }
  $module.AllIntegers = function*() {
    yield _dafny.ZERO;
    for (let j = _dafny.ONE;; j = j.plus(1)) {
      yield j;
      yield j.negated();
    }
  }
  $module.IntegerRange = function*(lo, hi) {
    if (lo === null) {
      while (true) {
        hi = hi.minus(1);
        yield hi;
      }
    } else if (hi === null) {
      while (true) {
        yield lo;
        lo = lo.plus(1);
      }
    } else {
      while (lo.isLessThan(hi)) {
        yield lo;
        lo = lo.plus(1);
      }
    }
  }
  $module.SingleValue = function*(v) {
    yield v;
  }
  $module.HaltException = class HaltException extends Error {
    constructor(message) {
      super(message)
    }
  }
  $module.HandleHaltExceptions = function(f) {
    try {
      f()
    } catch (e) {
      if (e instanceof _dafny.HaltException) {
        process.stdout.write("[Program halted] " + e.message + "\n")
        process.exitCode = 1
      } else {
        throw e
      }
    }
  }
  $module.FromMainArguments = function(args) {
    var a = [...args];
    a.splice(0, 2, args[0] + " " + args[1]);
    return a;
  }
  $module.UnicodeFromMainArguments = function(args) {
    return $module.FromMainArguments(args).map(_dafny.Seq.UnicodeFromString);
  }
  return $module;

  // What follows are routines private to the Dafny runtime
  function buildArray(initValue, ...dims) {
    if (dims.length === 0) {
      return initValue;
    } else {
      let a = Array(dims[0].toNumber());
      let b = Array.from(a, (x) => buildArray(initValue, ...dims.slice(1)));
      return b;
    }
  }
  function arrayElementsToString(a) {
    // like `a.join(", ")`, but calling _dafny.toString(x) on every element x instead of x.toString()
    let s = "";
    let sep = "";
    for (let x of a) {
      s += sep + _dafny.toString(x);
      sep = ", ";
    }
    return s;
  }
  function BigNumberGcd(a, b){  // gcd of two non-negative BigNumber's
    while (true) {
      if (a.isZero()) {
        return b;
      } else if (b.isZero()) {
        return a;
      }
      if (a.isLessThan(b)) {
        b = b.modulo(a);
      } else {
        a = a.modulo(b);
      }
    }
  }
})();
// Dafny program systemModulePopulator.dfy compiled into JavaScript
let _System = (function() {
  let $module = {};

  $module.nat = class nat {
    constructor () {
    }
    static get Default() {
      return _dafny.ZERO;
    }
    static _Is(__source) {
      let _0_x = (__source);
      return (_dafny.ZERO).isLessThanOrEqualTo(_0_x);
    }
  };

  return $module;
})(); // end of module _System
let TLA = (function() {
  let $module = {};


  $module.ModelValue = class ModelValue {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_ModelValue(name) {
      let $dt = new ModelValue(0);
      $dt.name = name;
      return $dt;
    }
    get is_ModelValue() { return this.$tag === 0; }
    get dtor_name() { return this.name; }
    toString() {
      if (this.$tag === 0) {
        return "TLA.ModelValue.ModelValue" + "(" + this.name.toVerbatimString(true) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.name, other.name);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return _dafny.Seq.UnicodeFromString("");
    }
    static Rtd() {
      return class {
        static get Default() {
          return ModelValue.Default();
        }
      };
    }
  }

  $module.Outcome = class Outcome {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Done(state) {
      let $dt = new Outcome(0);
      $dt.state = state;
      return $dt;
    }
    static create_Refused() {
      let $dt = new Outcome(1);
      return $dt;
    }
    get is_Done() { return this.$tag === 0; }
    get is_Refused() { return this.$tag === 1; }
    get dtor_state() { return this.state; }
    toString() {
      if (this.$tag === 0) {
        return "TLA.Outcome.Done" + "(" + _dafny.toString(this.state) + ")";
      } else if (this.$tag === 1) {
        return "TLA.Outcome.Refused";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.state, other.state);
      } else if (this.$tag === 1) {
        return other.$tag === 1;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return TLA.Outcome.create_Refused();
    }
    static Rtd() {
      return class {
        static get Default() {
          return Outcome.Default();
        }
      };
    }
  }
  return $module;
})(); // end of module TLA
let Model = (function() {
  let $module = {};


  $module.Constants = class Constants {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Constants(Contents, None, Outdated) {
      let $dt = new Constants(0);
      $dt.Contents = Contents;
      $dt.None = None;
      $dt.Outdated = Outdated;
      return $dt;
    }
    get is_Constants() { return this.$tag === 0; }
    get dtor_Contents() { return this.Contents; }
    get dtor_None() { return this.None; }
    get dtor_Outdated() { return this.Outdated; }
    toString() {
      if (this.$tag === 0) {
        return "Model.Constants.Constants" + "(" + _dafny.toString(this.Contents) + ", " + _dafny.toString(this.None) + ", " + _dafny.toString(this.Outdated) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.Contents, other.Contents) && _dafny.areEqual(this.None, other.None) && _dafny.areEqual(this.Outdated, other.Outdated);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Model.Constants.create_Constants(_dafny.Set.Empty, _dafny.Seq.UnicodeFromString(""), _dafny.Seq.UnicodeFromString(""));
    }
    static Rtd() {
      return class {
        static get Default() {
          return Constants.Default();
        }
      };
    }
  }

  $module.State = class State {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_State(content, status, hash, examined, running, phase, entry, asking) {
      let $dt = new State(0);
      $dt.content = content;
      $dt.status = status;
      $dt.hash = hash;
      $dt.examined = examined;
      $dt.running = running;
      $dt.phase = phase;
      $dt.entry = entry;
      $dt.asking = asking;
      return $dt;
    }
    get is_State() { return this.$tag === 0; }
    get dtor_content() { return this.content; }
    get dtor_status() { return this.status; }
    get dtor_hash() { return this.hash; }
    get dtor_examined() { return this.examined; }
    get dtor_running() { return this.running; }
    get dtor_phase() { return this.phase; }
    get dtor_entry() { return this.entry; }
    get dtor_asking() { return this.asking; }
    toString() {
      if (this.$tag === 0) {
        return "Model.State.State" + "(" + _dafny.toString(this.content) + ", " + _dafny.toString(this.status) + ", " + _dafny.toString(this.hash) + ", " + _dafny.toString(this.examined) + ", " + _dafny.toString(this.running) + ", " + this.phase.toVerbatimString(true) + ", " + this.entry.toVerbatimString(true) + ", " + _dafny.toString(this.asking) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.content, other.content) && _dafny.areEqual(this.status, other.status) && _dafny.areEqual(this.hash, other.hash) && _dafny.areEqual(this.examined, other.examined) && _dafny.areEqual(this.running, other.running) && _dafny.areEqual(this.phase, other.phase) && _dafny.areEqual(this.entry, other.entry) && this.asking === other.asking;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Model.State.create_State(_dafny.Map.Empty, _dafny.Map.Empty, _dafny.Map.Empty, _dafny.Map.Empty, _dafny.Map.Empty, _dafny.Seq.UnicodeFromString(""), _dafny.Seq.UnicodeFromString(""), false);
    }
    static Rtd() {
      return class {
        static get Default() {
          return State.Default();
        }
      };
    }
  }
  return $module;
})(); // end of module Model
let Gates = (function() {
  let $module = {};

  $module.__default = class __default {
    constructor () {
      this._tname = "Gates._default";
    }
    _parentTraits() {
      return [];
    }
    static Passing(c) {
      let _source0 = c;
      {
        if (_source0.is_Tla) {
          return Gates.Status.create_Passed();
        }
      }
      {
        if (_source0.is_Dafny) {
          return Gates.Status.create_Verified();
        }
      }
      {
        return Gates.Status.create_Built();
      }
    };
    static Rec(s, c) {
      let _source0 = c;
      {
        if (_source0.is_Tla) {
          return (s).dtor_tla;
        }
      }
      {
        if (_source0.is_Dafny) {
          return (s).dtor_dafny;
        }
      }
      {
        return (s).dtor_build;
      }
    };
    static CurrentInput(s, c) {
      let _source0 = c;
      {
        if (_source0.is_Tla) {
          return Gates.Hash.create_Hash(Gates.Option.create_Some((s).dtor_tlaInput), Gates.Option.create_None(), Gates.Option.create_Some((s).dtor_answers));
        }
      }
      {
        if (_source0.is_Dafny) {
          return Gates.Hash.create_Hash(Gates.Option.create_Some((s).dtor_tlaInput), Gates.Option.create_Some((s).dtor_dfyInput), Gates.Option.create_None());
        }
      }
      {
        return Gates.Hash.create_Hash(Gates.Option.create_None(), Gates.Option.create_Some((s).dtor_dfyInput), Gates.Option.create_None());
      }
    };
    static SetRec(s, c, r) {
      let _source0 = c;
      {
        if (_source0.is_Tla) {
          let _0_dt__update__tmp_h0 = s;
          let _1_dt__update_htla_h0 = r;
          return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, _1_dt__update_htla_h0, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_overrides, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
        }
      }
      {
        if (_source0.is_Dafny) {
          let _2_dt__update__tmp_h1 = s;
          let _3_dt__update_hdafny_h0 = r;
          return Gates.State.create_State((_2_dt__update__tmp_h1).dtor_tlaInput, (_2_dt__update__tmp_h1).dtor_dfyInput, (_2_dt__update__tmp_h1).dtor_tla, _3_dt__update_hdafny_h0, (_2_dt__update__tmp_h1).dtor_build, (_2_dt__update__tmp_h1).dtor_phase, (_2_dt__update__tmp_h1).dtor_overrides, (_2_dt__update__tmp_h1).dtor_openQuestions, (_2_dt__update__tmp_h1).dtor_answers);
        }
      }
      {
        let _4_dt__update__tmp_h2 = s;
        let _5_dt__update_hbuild_h0 = r;
        return Gates.State.create_State((_4_dt__update__tmp_h2).dtor_tlaInput, (_4_dt__update__tmp_h2).dtor_dfyInput, (_4_dt__update__tmp_h2).dtor_tla, (_4_dt__update__tmp_h2).dtor_dafny, _5_dt__update_hbuild_h0, (_4_dt__update__tmp_h2).dtor_phase, (_4_dt__update__tmp_h2).dtor_overrides, (_4_dt__update__tmp_h2).dtor_openQuestions, (_4_dt__update__tmp_h2).dtor_answers);
      }
    };
    static InterpretTlc(r) {
      let _source0 = (r).dtor_kind;
      {
        if (_source0.is_Missing) {
          return Gates.Status.create_Skipped();
        }
      }
      {
        if (_source0.is_TimedOut) {
          return Gates.Status.create_Timeout();
        }
      }
      {
        if (_source0.is_Errored) {
          return Gates.Status.create_Error();
        }
      }
      {
        if (((r).dtor_exitCode).isEqualTo(_dafny.ZERO)) {
          if (((!((r).dtor_completed)) || (((r).dtor_tally).is_None)) || ((_dafny.ZERO).isLessThan((((r).dtor_tally).dtor_value).dtor_queued))) {
            return Gates.Status.create_Error();
          } else if ((((((r).dtor_tally).dtor_value).dtor_distinct).isEqualTo(_dafny.ZERO)) || (((r).dtor_properties).isEqualTo(_dafny.ZERO))) {
            return Gates.Status.create_Failed();
          } else if (((r).dtor_idle).is_None) {
            return Gates.Status.create_Error();
          } else if ((_dafny.ZERO).isLessThan(((r).dtor_idle).dtor_value)) {
            return Gates.Status.create_Failed();
          } else {
            return Gates.Status.create_Passed();
          }
        } else if (((new BigNumber(10)).isLessThanOrEqualTo((r).dtor_exitCode)) && (((r).dtor_exitCode).isLessThanOrEqualTo(new BigNumber(14)))) {
          return Gates.Status.create_Failed();
        } else {
          return Gates.Status.create_Error();
        }
      }
    };
    static InterpretDafnyVerify(r) {
      let _source0 = (r).dtor_kind;
      {
        if (_source0.is_Missing) {
          return Gates.Status.create_Skipped();
        }
      }
      {
        if (_source0.is_TimedOut) {
          return Gates.Status.create_Timeout();
        }
      }
      {
        if (_source0.is_Errored) {
          return Gates.Status.create_Error();
        }
      }
      {
        if (((r).dtor_exitCode).isEqualTo(_dafny.ZERO)) {
          if (((r).dtor_counts).is_None) {
            return Gates.Status.create_Error();
          } else if (((_dafny.ZERO).isLessThan((((r).dtor_counts).dtor_value).dtor_errors)) || (((((r).dtor_counts).dtor_value).dtor_verified).isEqualTo(_dafny.ZERO))) {
            return Gates.Status.create_Failed();
          } else {
            return Gates.Status.create_Verified();
          }
        } else if (((r).dtor_exitCode).isEqualTo(new BigNumber(4))) {
          return Gates.Status.create_Failed();
        } else {
          return Gates.Status.create_Error();
        }
      }
    };
    static InterpretDafnyBuild(r) {
      let _source0 = (r).dtor_kind;
      {
        if (_source0.is_Missing) {
          return Gates.Status.create_Skipped();
        }
      }
      {
        if (_source0.is_TimedOut) {
          return Gates.Status.create_Timeout();
        }
      }
      {
        if (_source0.is_Errored) {
          return Gates.Status.create_Error();
        }
      }
      {
        if (((r).dtor_exitCode).isEqualTo(_dafny.ZERO)) {
          if (((r).dtor_fileCount).isEqualTo(_dafny.ZERO)) {
            return Gates.Status.create_Error();
          } else {
            return Gates.Status.create_Built();
          }
        } else {
          return Gates.Status.create_Failed();
        }
      }
    };
    static Fresh(s, c) {
      return (_dafny.areEqual((Gates.__default.Rec(s, c)).dtor_status, Gates.__default.Passing(c))) && (_dafny.areEqual((Gates.__default.Rec(s, c)).dtor_inputsHash, Gates.Option.create_Some(Gates.__default.CurrentInput(s, c))));
    };
    static Stale(s, c) {
      return (!_dafny.areEqual((Gates.__default.Rec(s, c)).dtor_status, Gates.Status.create_Pending())) && (!_dafny.areEqual((Gates.__default.Rec(s, c)).dtor_inputsHash, Gates.Option.create_Some(Gates.__default.CurrentInput(s, c))));
    };
    static CheckSatisfied(s, c) {
      return (_dafny.areEqual((Gates.__default.Rec(s, c)).dtor_status, Gates.__default.Passing(c))) && (!(Gates.__default.Stale(s, c)));
    };
    static Gate(p) {
      let _source0 = p;
      {
        let disjunctiveMatch0 = false;
        if (_source0.is_DafnyRefine) {
          disjunctiveMatch0 = true;
        }
        if (_source0.is_DafnyProve) {
          disjunctiveMatch0 = true;
        }
        if (disjunctiveMatch0) {
          return _dafny.Set.fromElements(Gates.Check.create_Tla());
        }
      }
      {
        let disjunctiveMatch1 = false;
        if (_source0.is_DafnyBuild) {
          disjunctiveMatch1 = true;
        }
        if (_source0.is_Implement) {
          disjunctiveMatch1 = true;
        }
        if (_source0.is_Validate) {
          disjunctiveMatch1 = true;
        }
        if (disjunctiveMatch1) {
          return _dafny.Set.fromElements(Gates.Check.create_Tla(), Gates.Check.create_Dafny());
        }
      }
      {
        return _dafny.Set.fromElements();
      }
    };
    static GateOpen(s, p) {
      return (((!(Gates.__default.Waiting(s, p))) && (!((Gates.__default.Gate(p)).contains(Gates.Check.create_Tla())) || (Gates.__default.CheckSatisfied(s, Gates.Check.create_Tla())))) && (!((Gates.__default.Gate(p)).contains(Gates.Check.create_Dafny())) || (Gates.__default.CheckSatisfied(s, Gates.Check.create_Dafny())))) && (!((Gates.__default.Gate(p)).contains(Gates.Check.create_Build())) || (Gates.__default.CheckSatisfied(s, Gates.Check.create_Build())));
    };
    static Rank(p) {
      let _source0 = p;
      {
        if (_source0.is_Discovery) {
          return _dafny.ZERO;
        }
      }
      {
        if (_source0.is_Requirements) {
          return _dafny.ONE;
        }
      }
      {
        if (_source0.is_TlaModel) {
          return new BigNumber(2);
        }
      }
      {
        if (_source0.is_TlaCheck) {
          return new BigNumber(3);
        }
      }
      {
        if (_source0.is_DafnyRefine) {
          return new BigNumber(4);
        }
      }
      {
        if (_source0.is_DafnyProve) {
          return new BigNumber(5);
        }
      }
      {
        if (_source0.is_DafnyBuild) {
          return new BigNumber(6);
        }
      }
      {
        if (_source0.is_Implement) {
          return new BigNumber(7);
        }
      }
      {
        return new BigNumber(8);
      }
    };
    static AutoTarget(c) {
      let _source0 = c;
      {
        if (_source0.is_Tla) {
          return Gates.Phase.create_DafnyRefine();
        }
      }
      {
        if (_source0.is_Dafny) {
          return Gates.Phase.create_DafnyBuild();
        }
      }
      {
        return Gates.Phase.create_Implement();
      }
    };
    static Edit(s, tlaInput, dfyInput) {
      let _0_dt__update__tmp_h0 = s;
      let _1_dt__update_hdfyInput_h0 = dfyInput;
      let _2_dt__update_htlaInput_h0 = tlaInput;
      return Gates.State.create_State(_2_dt__update_htlaInput_h0, _1_dt__update_hdfyInput_h0, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_overrides, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
    };
    static Ask(s) {
      let _0_dt__update__tmp_h0 = s;
      let _1_dt__update_hopenQuestions_h0 = ((s).dtor_openQuestions).plus(_dafny.ONE);
      return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_overrides, _1_dt__update_hopenQuestions_h0, (_0_dt__update__tmp_h0).dtor_answers);
    };
    static Settle(s, answered) {
      let _pat_let_tv0 = s;
      let _pat_let_tv1 = s;
      let _pat_let_tv2 = answered;
      let _pat_let_tv3 = s;
      if (((s).dtor_openQuestions).isEqualTo(_dafny.ZERO)) {
        return Gates.Option.create_None();
      } else {
        return Gates.Option.create_Some(function (_pat_let0_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let1_0) {
      return function (_1_dt__update_hanswers_h0) {
        return function (_pat_let2_0) {
          return function (_2_dt__update_hopenQuestions_h0) {
            return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_overrides, _2_dt__update_hopenQuestions_h0, _1_dt__update_hanswers_h0);
          }(_pat_let2_0);
        }(((_pat_let_tv3).dtor_openQuestions).minus(_dafny.ONE));
      }(_pat_let1_0);
    }(((_pat_let_tv2) ? (((_pat_let_tv0).dtor_answers).plus(_dafny.ONE)) : ((_pat_let_tv1).dtor_answers)));
  }(_pat_let0_0);
}(s));
      }
    };
    static Waiting(s, p) {
      return (!(Gates.__default.Gate(p)).equals(_dafny.Set.fromElements())) && ((_dafny.ZERO).isLessThan((s).dtor_openQuestions));
    };
    static Enter(s, p, force) {
      let _pat_let_tv0 = p;
      let _pat_let_tv1 = s;
      let _pat_let_tv2 = p;
      let _pat_let_tv3 = p;
      if (_dafny.areEqual(p, Gates.Phase.create_Validate())) {
        return Gates.Option.create_None();
      } else if (Gates.__default.GateOpen(s, p)) {
        return Gates.Option.create_Some(function (_pat_let3_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let4_0) {
      return function (_1_dt__update_hphase_h0) {
        return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, _1_dt__update_hphase_h0, (_0_dt__update__tmp_h0).dtor_overrides, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
      }(_pat_let4_0);
    }(_pat_let_tv0);
  }(_pat_let3_0);
}(s));
      } else if ((force) && (!(Gates.__default.Waiting(s, p)))) {
        return Gates.Option.create_Some(function (_pat_let5_0) {
  return function (_2_dt__update__tmp_h1) {
    return function (_pat_let6_0) {
      return function (_3_dt__update_hoverrides_h0) {
        return function (_pat_let7_0) {
          return function (_4_dt__update_hphase_h1) {
            return Gates.State.create_State((_2_dt__update__tmp_h1).dtor_tlaInput, (_2_dt__update__tmp_h1).dtor_dfyInput, (_2_dt__update__tmp_h1).dtor_tla, (_2_dt__update__tmp_h1).dtor_dafny, (_2_dt__update__tmp_h1).dtor_build, _4_dt__update_hphase_h1, _3_dt__update_hoverrides_h0, (_2_dt__update__tmp_h1).dtor_openQuestions, (_2_dt__update__tmp_h1).dtor_answers);
          }(_pat_let7_0);
        }(_pat_let_tv3);
      }(_pat_let6_0);
    }(_dafny.Seq.Concat((_pat_let_tv1).dtor_overrides, _dafny.Seq.of(_pat_let_tv2)));
  }(_pat_let5_0);
}(s));
      } else {
        return Gates.Option.create_None();
      }
    };
    static StartBuild(s, force) {
      let _pat_let_tv0 = s;
      if (Gates.__default.GateOpen(s, Gates.Phase.create_DafnyBuild())) {
        return Gates.Option.create_Some(s);
      } else if ((force) && (!(Gates.__default.Waiting(s, Gates.Phase.create_DafnyBuild())))) {
        return Gates.Option.create_Some(function (_pat_let8_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let9_0) {
      return function (_1_dt__update_hoverrides_h0) {
        return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, (_0_dt__update__tmp_h0).dtor_phase, _1_dt__update_hoverrides_h0, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
      }(_pat_let9_0);
    }(_dafny.Seq.Concat((_pat_let_tv0).dtor_overrides, _dafny.Seq.of(Gates.Phase.create_DafnyBuild())));
  }(_pat_let8_0);
}(s));
      } else {
        return Gates.Option.create_None();
      }
    };
    static AutoAdvance(s, c, target) {
      if (((Gates.__default.GateOpen(s, target)) && (Gates.__default.Fresh(s, c))) && ((Gates.__default.Rank((s).dtor_phase)).isLessThan(Gates.__default.Rank(target)))) {
        let _0_dt__update__tmp_h0 = s;
        let _1_dt__update_hphase_h0 = target;
        return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, _1_dt__update_hphase_h0, (_0_dt__update__tmp_h0).dtor_overrides, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
      } else {
        return s;
      }
    };
    static Finish(s, c, verdict, snapshot) {
      let _0_s1 = Gates.__default.SetRec(s, c, Gates.CheckRecord.create_CheckRecord(verdict, Gates.Option.create_Some(snapshot)));
      if (_dafny.areEqual(verdict, Gates.__default.Passing(c))) {
        return Gates.__default.AutoAdvance(_0_s1, c, Gates.__default.AutoTarget(c));
      } else {
        return _0_s1;
      }
    };
    static ValidateSpec(s, usesBuild) {
      if ((Gates.__default.GateOpen(s, Gates.Phase.create_Validate())) && (!(usesBuild) || (Gates.__default.CheckSatisfied(s, Gates.Check.create_Build())))) {
        return Gates.Option.create_Some(function (_pat_let10_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let11_0) {
      return function (_1_dt__update_hphase_h0) {
        return Gates.State.create_State((_0_dt__update__tmp_h0).dtor_tlaInput, (_0_dt__update__tmp_h0).dtor_dfyInput, (_0_dt__update__tmp_h0).dtor_tla, (_0_dt__update__tmp_h0).dtor_dafny, (_0_dt__update__tmp_h0).dtor_build, _1_dt__update_hphase_h0, (_0_dt__update__tmp_h0).dtor_overrides, (_0_dt__update__tmp_h0).dtor_openQuestions, (_0_dt__update__tmp_h0).dtor_answers);
      }(_pat_let11_0);
    }(Gates.Phase.create_Validate());
  }(_pat_let10_0);
}(s));
      } else {
        return Gates.Option.create_None();
      }
    };
  };

  $module.Option = class Option {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_None() {
      let $dt = new Option(0);
      return $dt;
    }
    static create_Some(value) {
      let $dt = new Option(1);
      $dt.value = value;
      return $dt;
    }
    get is_None() { return this.$tag === 0; }
    get is_Some() { return this.$tag === 1; }
    get dtor_value() { return this.value; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Option.None";
      } else if (this.$tag === 1) {
        return "Gates.Option.Some" + "(" + _dafny.toString(this.value) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0;
      } else if (this.$tag === 1) {
        return other.$tag === 1 && _dafny.areEqual(this.value, other.value);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Option.create_None();
    }
    static Rtd() {
      return class {
        static get Default() {
          return Option.Default();
        }
      };
    }
  }

  $module.Check = class Check {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Tla() {
      let $dt = new Check(0);
      return $dt;
    }
    static create_Dafny() {
      let $dt = new Check(1);
      return $dt;
    }
    static create_Build() {
      let $dt = new Check(2);
      return $dt;
    }
    get is_Tla() { return this.$tag === 0; }
    get is_Dafny() { return this.$tag === 1; }
    get is_Build() { return this.$tag === 2; }
    static get AllSingletonConstructors() {
      return this.AllSingletonConstructors_();
    }
    static *AllSingletonConstructors_() {
      yield Check.create_Tla();
      yield Check.create_Dafny();
      yield Check.create_Build();
    }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Check.Tla";
      } else if (this.$tag === 1) {
        return "Gates.Check.Dafny";
      } else if (this.$tag === 2) {
        return "Gates.Check.Build";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0;
      } else if (this.$tag === 1) {
        return other.$tag === 1;
      } else if (this.$tag === 2) {
        return other.$tag === 2;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Check.create_Tla();
    }
    static Rtd() {
      return class {
        static get Default() {
          return Check.Default();
        }
      };
    }
  }

  $module.Status = class Status {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Pending() {
      let $dt = new Status(0);
      return $dt;
    }
    static create_Passed() {
      let $dt = new Status(1);
      return $dt;
    }
    static create_Verified() {
      let $dt = new Status(2);
      return $dt;
    }
    static create_Built() {
      let $dt = new Status(3);
      return $dt;
    }
    static create_Failed() {
      let $dt = new Status(4);
      return $dt;
    }
    static create_Error() {
      let $dt = new Status(5);
      return $dt;
    }
    static create_Timeout() {
      let $dt = new Status(6);
      return $dt;
    }
    static create_Skipped() {
      let $dt = new Status(7);
      return $dt;
    }
    get is_Pending() { return this.$tag === 0; }
    get is_Passed() { return this.$tag === 1; }
    get is_Verified() { return this.$tag === 2; }
    get is_Built() { return this.$tag === 3; }
    get is_Failed() { return this.$tag === 4; }
    get is_Error() { return this.$tag === 5; }
    get is_Timeout() { return this.$tag === 6; }
    get is_Skipped() { return this.$tag === 7; }
    static get AllSingletonConstructors() {
      return this.AllSingletonConstructors_();
    }
    static *AllSingletonConstructors_() {
      yield Status.create_Pending();
      yield Status.create_Passed();
      yield Status.create_Verified();
      yield Status.create_Built();
      yield Status.create_Failed();
      yield Status.create_Error();
      yield Status.create_Timeout();
      yield Status.create_Skipped();
    }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Status.Pending";
      } else if (this.$tag === 1) {
        return "Gates.Status.Passed";
      } else if (this.$tag === 2) {
        return "Gates.Status.Verified";
      } else if (this.$tag === 3) {
        return "Gates.Status.Built";
      } else if (this.$tag === 4) {
        return "Gates.Status.Failed";
      } else if (this.$tag === 5) {
        return "Gates.Status.Error";
      } else if (this.$tag === 6) {
        return "Gates.Status.Timeout";
      } else if (this.$tag === 7) {
        return "Gates.Status.Skipped";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0;
      } else if (this.$tag === 1) {
        return other.$tag === 1;
      } else if (this.$tag === 2) {
        return other.$tag === 2;
      } else if (this.$tag === 3) {
        return other.$tag === 3;
      } else if (this.$tag === 4) {
        return other.$tag === 4;
      } else if (this.$tag === 5) {
        return other.$tag === 5;
      } else if (this.$tag === 6) {
        return other.$tag === 6;
      } else if (this.$tag === 7) {
        return other.$tag === 7;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Status.create_Pending();
    }
    static Rtd() {
      return class {
        static get Default() {
          return Status.Default();
        }
      };
    }
  }

  $module.Phase = class Phase {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Discovery() {
      let $dt = new Phase(0);
      return $dt;
    }
    static create_Requirements() {
      let $dt = new Phase(1);
      return $dt;
    }
    static create_TlaModel() {
      let $dt = new Phase(2);
      return $dt;
    }
    static create_TlaCheck() {
      let $dt = new Phase(3);
      return $dt;
    }
    static create_DafnyRefine() {
      let $dt = new Phase(4);
      return $dt;
    }
    static create_DafnyProve() {
      let $dt = new Phase(5);
      return $dt;
    }
    static create_DafnyBuild() {
      let $dt = new Phase(6);
      return $dt;
    }
    static create_Implement() {
      let $dt = new Phase(7);
      return $dt;
    }
    static create_Validate() {
      let $dt = new Phase(8);
      return $dt;
    }
    get is_Discovery() { return this.$tag === 0; }
    get is_Requirements() { return this.$tag === 1; }
    get is_TlaModel() { return this.$tag === 2; }
    get is_TlaCheck() { return this.$tag === 3; }
    get is_DafnyRefine() { return this.$tag === 4; }
    get is_DafnyProve() { return this.$tag === 5; }
    get is_DafnyBuild() { return this.$tag === 6; }
    get is_Implement() { return this.$tag === 7; }
    get is_Validate() { return this.$tag === 8; }
    static get AllSingletonConstructors() {
      return this.AllSingletonConstructors_();
    }
    static *AllSingletonConstructors_() {
      yield Phase.create_Discovery();
      yield Phase.create_Requirements();
      yield Phase.create_TlaModel();
      yield Phase.create_TlaCheck();
      yield Phase.create_DafnyRefine();
      yield Phase.create_DafnyProve();
      yield Phase.create_DafnyBuild();
      yield Phase.create_Implement();
      yield Phase.create_Validate();
    }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Phase.Discovery";
      } else if (this.$tag === 1) {
        return "Gates.Phase.Requirements";
      } else if (this.$tag === 2) {
        return "Gates.Phase.TlaModel";
      } else if (this.$tag === 3) {
        return "Gates.Phase.TlaCheck";
      } else if (this.$tag === 4) {
        return "Gates.Phase.DafnyRefine";
      } else if (this.$tag === 5) {
        return "Gates.Phase.DafnyProve";
      } else if (this.$tag === 6) {
        return "Gates.Phase.DafnyBuild";
      } else if (this.$tag === 7) {
        return "Gates.Phase.Implement";
      } else if (this.$tag === 8) {
        return "Gates.Phase.Validate";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0;
      } else if (this.$tag === 1) {
        return other.$tag === 1;
      } else if (this.$tag === 2) {
        return other.$tag === 2;
      } else if (this.$tag === 3) {
        return other.$tag === 3;
      } else if (this.$tag === 4) {
        return other.$tag === 4;
      } else if (this.$tag === 5) {
        return other.$tag === 5;
      } else if (this.$tag === 6) {
        return other.$tag === 6;
      } else if (this.$tag === 7) {
        return other.$tag === 7;
      } else if (this.$tag === 8) {
        return other.$tag === 8;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Phase.create_Discovery();
    }
    static Rtd() {
      return class {
        static get Default() {
          return Phase.Default();
        }
      };
    }
  }

  $module.Hash = class Hash {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Hash(tla, dfy, answers) {
      let $dt = new Hash(0);
      $dt.tla = tla;
      $dt.dfy = dfy;
      $dt.answers = answers;
      return $dt;
    }
    get is_Hash() { return this.$tag === 0; }
    get dtor_tla() { return this.tla; }
    get dtor_dfy() { return this.dfy; }
    get dtor_answers() { return this.answers; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Hash.Hash" + "(" + _dafny.toString(this.tla) + ", " + _dafny.toString(this.dfy) + ", " + _dafny.toString(this.answers) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.tla, other.tla) && _dafny.areEqual(this.dfy, other.dfy) && _dafny.areEqual(this.answers, other.answers);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Hash.create_Hash(Gates.Option.Default(), Gates.Option.Default(), Gates.Option.Default());
    }
    static Rtd() {
      return class {
        static get Default() {
          return Hash.Default();
        }
      };
    }
  }

  $module.CheckRecord = class CheckRecord {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_CheckRecord(status, inputsHash) {
      let $dt = new CheckRecord(0);
      $dt.status = status;
      $dt.inputsHash = inputsHash;
      return $dt;
    }
    get is_CheckRecord() { return this.$tag === 0; }
    get dtor_status() { return this.status; }
    get dtor_inputsHash() { return this.inputsHash; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.CheckRecord.CheckRecord" + "(" + _dafny.toString(this.status) + ", " + _dafny.toString(this.inputsHash) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.status, other.status) && _dafny.areEqual(this.inputsHash, other.inputsHash);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.CheckRecord.create_CheckRecord(Gates.Status.Default(), Gates.Option.Default());
    }
    static Rtd() {
      return class {
        static get Default() {
          return CheckRecord.Default();
        }
      };
    }
  }

  $module.State = class State {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_State(tlaInput, dfyInput, tla, dafny, build, phase, overrides, openQuestions, answers) {
      let $dt = new State(0);
      $dt.tlaInput = tlaInput;
      $dt.dfyInput = dfyInput;
      $dt.tla = tla;
      $dt.dafny = dafny;
      $dt.build = build;
      $dt.phase = phase;
      $dt.overrides = overrides;
      $dt.openQuestions = openQuestions;
      $dt.answers = answers;
      return $dt;
    }
    get is_State() { return this.$tag === 0; }
    get dtor_tlaInput() { return this.tlaInput; }
    get dtor_dfyInput() { return this.dfyInput; }
    get dtor_tla() { return this.tla; }
    get dtor_dafny() { return this.dafny; }
    get dtor_build() { return this.build; }
    get dtor_phase() { return this.phase; }
    get dtor_overrides() { return this.overrides; }
    get dtor_openQuestions() { return this.openQuestions; }
    get dtor_answers() { return this.answers; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.State.State" + "(" + this.tlaInput.toVerbatimString(true) + ", " + this.dfyInput.toVerbatimString(true) + ", " + _dafny.toString(this.tla) + ", " + _dafny.toString(this.dafny) + ", " + _dafny.toString(this.build) + ", " + _dafny.toString(this.phase) + ", " + _dafny.toString(this.overrides) + ", " + _dafny.toString(this.openQuestions) + ", " + _dafny.toString(this.answers) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.tlaInput, other.tlaInput) && _dafny.areEqual(this.dfyInput, other.dfyInput) && _dafny.areEqual(this.tla, other.tla) && _dafny.areEqual(this.dafny, other.dafny) && _dafny.areEqual(this.build, other.build) && _dafny.areEqual(this.phase, other.phase) && _dafny.areEqual(this.overrides, other.overrides) && _dafny.areEqual(this.openQuestions, other.openQuestions) && _dafny.areEqual(this.answers, other.answers);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.State.create_State(_dafny.Seq.UnicodeFromString(""), _dafny.Seq.UnicodeFromString(""), Gates.CheckRecord.Default(), Gates.CheckRecord.Default(), Gates.CheckRecord.Default(), Gates.Phase.Default(), _dafny.Seq.of(), _dafny.ZERO, _dafny.ZERO);
    }
    static Rtd() {
      return class {
        static get Default() {
          return State.Default();
        }
      };
    }
  }

  $module.RunKind = class RunKind {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Exited() {
      let $dt = new RunKind(0);
      return $dt;
    }
    static create_Missing() {
      let $dt = new RunKind(1);
      return $dt;
    }
    static create_TimedOut() {
      let $dt = new RunKind(2);
      return $dt;
    }
    static create_Errored() {
      let $dt = new RunKind(3);
      return $dt;
    }
    get is_Exited() { return this.$tag === 0; }
    get is_Missing() { return this.$tag === 1; }
    get is_TimedOut() { return this.$tag === 2; }
    get is_Errored() { return this.$tag === 3; }
    static get AllSingletonConstructors() {
      return this.AllSingletonConstructors_();
    }
    static *AllSingletonConstructors_() {
      yield RunKind.create_Exited();
      yield RunKind.create_Missing();
      yield RunKind.create_TimedOut();
      yield RunKind.create_Errored();
    }
    toString() {
      if (this.$tag === 0) {
        return "Gates.RunKind.Exited";
      } else if (this.$tag === 1) {
        return "Gates.RunKind.Missing";
      } else if (this.$tag === 2) {
        return "Gates.RunKind.TimedOut";
      } else if (this.$tag === 3) {
        return "Gates.RunKind.Errored";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0;
      } else if (this.$tag === 1) {
        return other.$tag === 1;
      } else if (this.$tag === 2) {
        return other.$tag === 2;
      } else if (this.$tag === 3) {
        return other.$tag === 3;
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.RunKind.create_Exited();
    }
    static Rtd() {
      return class {
        static get Default() {
          return RunKind.Default();
        }
      };
    }
  }

  $module.Tally = class Tally {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Tally(distinct, queued) {
      let $dt = new Tally(0);
      $dt.distinct = distinct;
      $dt.queued = queued;
      return $dt;
    }
    get is_Tally() { return this.$tag === 0; }
    get dtor_distinct() { return this.distinct; }
    get dtor_queued() { return this.queued; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Tally.Tally" + "(" + _dafny.toString(this.distinct) + ", " + _dafny.toString(this.queued) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.distinct, other.distinct) && _dafny.areEqual(this.queued, other.queued);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Tally.create_Tally(_dafny.ZERO, _dafny.ZERO);
    }
    static Rtd() {
      return class {
        static get Default() {
          return Tally.Default();
        }
      };
    }
  }

  $module.TlcRun = class TlcRun {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_TlcRun(kind, exitCode, completed, tally, properties, idle) {
      let $dt = new TlcRun(0);
      $dt.kind = kind;
      $dt.exitCode = exitCode;
      $dt.completed = completed;
      $dt.tally = tally;
      $dt.properties = properties;
      $dt.idle = idle;
      return $dt;
    }
    get is_TlcRun() { return this.$tag === 0; }
    get dtor_kind() { return this.kind; }
    get dtor_exitCode() { return this.exitCode; }
    get dtor_completed() { return this.completed; }
    get dtor_tally() { return this.tally; }
    get dtor_properties() { return this.properties; }
    get dtor_idle() { return this.idle; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.TlcRun.TlcRun" + "(" + _dafny.toString(this.kind) + ", " + _dafny.toString(this.exitCode) + ", " + _dafny.toString(this.completed) + ", " + _dafny.toString(this.tally) + ", " + _dafny.toString(this.properties) + ", " + _dafny.toString(this.idle) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.kind, other.kind) && _dafny.areEqual(this.exitCode, other.exitCode) && this.completed === other.completed && _dafny.areEqual(this.tally, other.tally) && _dafny.areEqual(this.properties, other.properties) && _dafny.areEqual(this.idle, other.idle);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.TlcRun.create_TlcRun(Gates.RunKind.Default(), _dafny.ZERO, false, Gates.Option.Default(), _dafny.ZERO, Gates.Option.Default());
    }
    static Rtd() {
      return class {
        static get Default() {
          return TlcRun.Default();
        }
      };
    }
  }

  $module.Counts = class Counts {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_Counts(verified, errors) {
      let $dt = new Counts(0);
      $dt.verified = verified;
      $dt.errors = errors;
      return $dt;
    }
    get is_Counts() { return this.$tag === 0; }
    get dtor_verified() { return this.verified; }
    get dtor_errors() { return this.errors; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.Counts.Counts" + "(" + _dafny.toString(this.verified) + ", " + _dafny.toString(this.errors) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.verified, other.verified) && _dafny.areEqual(this.errors, other.errors);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.Counts.create_Counts(_dafny.ZERO, _dafny.ZERO);
    }
    static Rtd() {
      return class {
        static get Default() {
          return Counts.Default();
        }
      };
    }
  }

  $module.DafnyRun = class DafnyRun {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_DafnyRun(kind, exitCode, counts) {
      let $dt = new DafnyRun(0);
      $dt.kind = kind;
      $dt.exitCode = exitCode;
      $dt.counts = counts;
      return $dt;
    }
    get is_DafnyRun() { return this.$tag === 0; }
    get dtor_kind() { return this.kind; }
    get dtor_exitCode() { return this.exitCode; }
    get dtor_counts() { return this.counts; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.DafnyRun.DafnyRun" + "(" + _dafny.toString(this.kind) + ", " + _dafny.toString(this.exitCode) + ", " + _dafny.toString(this.counts) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.kind, other.kind) && _dafny.areEqual(this.exitCode, other.exitCode) && _dafny.areEqual(this.counts, other.counts);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.DafnyRun.create_DafnyRun(Gates.RunKind.Default(), _dafny.ZERO, Gates.Option.Default());
    }
    static Rtd() {
      return class {
        static get Default() {
          return DafnyRun.Default();
        }
      };
    }
  }

  $module.BuildRun = class BuildRun {
    constructor(tag) {
      this.$tag = tag;
    }
    static create_BuildRun(kind, exitCode, fileCount) {
      let $dt = new BuildRun(0);
      $dt.kind = kind;
      $dt.exitCode = exitCode;
      $dt.fileCount = fileCount;
      return $dt;
    }
    get is_BuildRun() { return this.$tag === 0; }
    get dtor_kind() { return this.kind; }
    get dtor_exitCode() { return this.exitCode; }
    get dtor_fileCount() { return this.fileCount; }
    toString() {
      if (this.$tag === 0) {
        return "Gates.BuildRun.BuildRun" + "(" + _dafny.toString(this.kind) + ", " + _dafny.toString(this.exitCode) + ", " + _dafny.toString(this.fileCount) + ")";
      } else  {
        return "<unexpected>";
      }
    }
    equals(other) {
      if (this === other) {
        return true;
      } else if (this.$tag === 0) {
        return other.$tag === 0 && _dafny.areEqual(this.kind, other.kind) && _dafny.areEqual(this.exitCode, other.exitCode) && _dafny.areEqual(this.fileCount, other.fileCount);
      } else  {
        return false; // unexpected
      }
    }
    static Default() {
      return Gates.BuildRun.create_BuildRun(Gates.RunKind.Default(), _dafny.ZERO, _dafny.ZERO);
    }
    static Rtd() {
      return class {
        static get Default() {
          return BuildRun.Default();
        }
      };
    }
  }
  return $module;
})(); // end of module Gates
let PhaseGates = (function() {
  let $module = {};

  $module.__default = class __default {
    constructor () {
      this._tname = "PhaseGates._default";
    }
    _parentTraits() {
      return [];
    }
    static CheckOf(c) {
      if (_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("tla"))) {
        return Gates.Check.create_Tla();
      } else if (_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("dafny"))) {
        return Gates.Check.create_Dafny();
      } else {
        return Gates.Check.create_Build();
      }
    };
    static StatusOf(s) {
      if (_dafny.areEqual(s, _dafny.Seq.UnicodeFromString("pending"))) {
        return Gates.Status.create_Pending();
      } else if (_dafny.areEqual(s, _dafny.Seq.UnicodeFromString("passed"))) {
        return Gates.Status.create_Passed();
      } else if (_dafny.areEqual(s, _dafny.Seq.UnicodeFromString("verified"))) {
        return Gates.Status.create_Verified();
      } else if (_dafny.areEqual(s, _dafny.Seq.UnicodeFromString("built"))) {
        return Gates.Status.create_Built();
      } else if (_dafny.areEqual(s, _dafny.Seq.UnicodeFromString("skipped"))) {
        return Gates.Status.create_Skipped();
      } else {
        return Gates.Status.create_Failed();
      }
    };
    static PhaseOf(p) {
      if (_dafny.areEqual(p, _dafny.Seq.UnicodeFromString("dafny-refine"))) {
        return Gates.Phase.create_DafnyRefine();
      } else if (_dafny.areEqual(p, _dafny.Seq.UnicodeFromString("dafny-prove"))) {
        return Gates.Phase.create_DafnyProve();
      } else if (_dafny.areEqual(p, _dafny.Seq.UnicodeFromString("dafny-build"))) {
        return Gates.Phase.create_DafnyBuild();
      } else if (_dafny.areEqual(p, _dafny.Seq.UnicodeFromString("implement"))) {
        return Gates.Phase.create_Implement();
      } else if (_dafny.areEqual(p, _dafny.Seq.UnicodeFromString("validate"))) {
        return Gates.Phase.create_Validate();
      } else {
        return Gates.Phase.create_TlaModel();
      }
    };
    static PhaseName(p) {
      let _source0 = p;
      {
        if (_source0.is_DafnyRefine) {
          return _dafny.Seq.UnicodeFromString("dafny-refine");
        }
      }
      {
        if (_source0.is_DafnyProve) {
          return _dafny.Seq.UnicodeFromString("dafny-prove");
        }
      }
      {
        if (_source0.is_DafnyBuild) {
          return _dafny.Seq.UnicodeFromString("dafny-build");
        }
      }
      {
        if (_source0.is_Implement) {
          return _dafny.Seq.UnicodeFromString("implement");
        }
      }
      {
        if (_source0.is_Validate) {
          return _dafny.Seq.UnicodeFromString("validate");
        }
      }
      {
        return _dafny.Seq.UnicodeFromString("tla-model");
      }
    };
    static Shaped(s) {
      return (((((((((((((s).dtor_content).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy")))) && ((((s).dtor_status).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"), _dafny.Seq.UnicodeFromString("build"))))) && ((((s).dtor_hash).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"), _dafny.Seq.UnicodeFromString("build"))))) && ((((s).dtor_running).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"), _dafny.Seq.UnicodeFromString("build"))))) && ((((s).dtor_examined).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"), _dafny.Seq.UnicodeFromString("build"))))) && (((((s).dtor_hash).get(_dafny.Seq.UnicodeFromString("tla"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))))) && (((((s).dtor_hash).get(_dafny.Seq.UnicodeFromString("dafny"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))))) && (((((s).dtor_hash).get(_dafny.Seq.UnicodeFromString("build"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))))) && (((((s).dtor_running).get(_dafny.Seq.UnicodeFromString("tla"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))))) && (((((s).dtor_running).get(_dafny.Seq.UnicodeFromString("dafny"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))))) && (((((s).dtor_running).get(_dafny.Seq.UnicodeFromString("build"))).Keys).equals(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))));
    };
    static Part(consts, v) {
      if (_dafny.areEqual(v, (consts).dtor_None)) {
        return Gates.Option.create_None();
      } else {
        return Gates.Option.create_Some((v));
      }
    };
    static HashOf(consts, h, c) {
      return Gates.Hash.create_Hash(PhaseGates.__default.Part(consts, (h).get(_dafny.Seq.UnicodeFromString("tla"))), PhaseGates.__default.Part(consts, (h).get(_dafny.Seq.UnicodeFromString("dfy"))), ((!_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("tla"))) ? (Gates.Option.create_None()) : (((_dafny.areEqual((h).get(_dafny.Seq.UnicodeFromString("tla")), (consts).dtor_Outdated)) ? (Gates.Option.create_Some(_dafny.ZERO)) : (Gates.Option.create_Some(_dafny.ONE))))));
    };
    static Record(consts, s, c) {
      return Gates.CheckRecord.create_CheckRecord(PhaseGates.__default.StatusOf(((s).dtor_status).get(c)), Gates.Option.create_Some(PhaseGates.__default.HashOf(consts, ((s).dtor_hash).get(c), c)));
    };
    static Abs(consts, s) {
      return Gates.State.create_State((((s).dtor_content).get(_dafny.Seq.UnicodeFromString("tla"))), (((s).dtor_content).get(_dafny.Seq.UnicodeFromString("dfy"))), PhaseGates.__default.Record(consts, s, _dafny.Seq.UnicodeFromString("tla")), PhaseGates.__default.Record(consts, s, _dafny.Seq.UnicodeFromString("dafny")), PhaseGates.__default.Record(consts, s, _dafny.Seq.UnicodeFromString("build")), PhaseGates.__default.PhaseOf((s).dtor_phase), _dafny.Seq.of(), (((s).dtor_asking) ? (_dafny.ONE) : (_dafny.ZERO)), _dafny.ONE);
    };
    static Snap(consts, s, c) {
      return _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),((_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("build"))) ? ((consts).dtor_None) : (((s).dtor_content).get(_dafny.Seq.UnicodeFromString("tla"))))).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),((_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("tla"))) ? ((consts).dtor_None) : (((s).dtor_content).get(_dafny.Seq.UnicodeFromString("dfy")))));
    };
    static Start(consts) {
      let post = Model.State.Default();
      let _0_v;
      L_ASSIGN_SUCH_THAT_0: {
        for (const _assign_such_that_0 of ((consts).dtor_Contents).Elements) {
          _0_v = _assign_such_that_0;
          if (((consts).dtor_Contents).contains(_0_v)) {
            break L_ASSIGN_SUCH_THAT_0;
          }
        }
        throw new Error("assign-such-that search produced no value");
      }
      let _1_none;
      _1_none = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),(consts).dtor_None).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),(consts).dtor_None);
      let _2_nothing;
      _2_nothing = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),_1_none).updateUnsafe(_dafny.Seq.UnicodeFromString("dafny"),_1_none).updateUnsafe(_dafny.Seq.UnicodeFromString("build"),_1_none);
      post = Model.State.create_State(_dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),_0_v).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),_0_v), _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),_dafny.Seq.UnicodeFromString("pending")).updateUnsafe(_dafny.Seq.UnicodeFromString("dafny"),_dafny.Seq.UnicodeFromString("pending")).updateUnsafe(_dafny.Seq.UnicodeFromString("build"),_dafny.Seq.UnicodeFromString("pending")), _2_nothing, _2_nothing, _2_nothing, _dafny.Seq.UnicodeFromString("tla-model"), _dafny.Seq.UnicodeFromString("open"), false);
      return post;
    }
    static Edit(consts, pre, f, v) {
      let outcome = TLA.Outcome.Default();
      let _out0;
      _out0 = PhaseGates.__default.EditStep(consts, pre, f, v);
      outcome = _out0;
      return outcome;
    }
    static EditStep(consts, pre, f, v) {
      let outcome = TLA.Outcome.Default();
      if (((!(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dfy"))).contains(f)) || (!((consts).dtor_Contents).contains(v))) || (_dafny.areEqual(v, ((pre).dtor_content).get(f)))) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _pat_let_tv0 = pre;
      let _pat_let_tv1 = f;
      let _pat_let_tv2 = v;
      outcome = TLA.Outcome.create_Done(function (_pat_let12_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let13_0) {
      return function (_1_dt__update_hcontent_h0) {
        return Model.State.create_State(_1_dt__update_hcontent_h0, (_0_dt__update__tmp_h0).dtor_status, (_0_dt__update__tmp_h0).dtor_hash, (_0_dt__update__tmp_h0).dtor_examined, (_0_dt__update__tmp_h0).dtor_running, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_entry, (_0_dt__update__tmp_h0).dtor_asking);
      }(_pat_let13_0);
    }(((_pat_let_tv0).dtor_content).update(_pat_let_tv1, _pat_let_tv2));
  }(_pat_let12_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Ask(consts, pre) {
      let outcome = TLA.Outcome.Default();
      let _0_after;
      _0_after = Gates.__default.Ask(PhaseGates.__default.Abs(consts, pre));
      let _pat_let_tv0 = _0_after;
      outcome = TLA.Outcome.create_Done(function (_pat_let14_0) {
  return function (_1_dt__update__tmp_h0) {
    return function (_pat_let15_0) {
      return function (_2_dt__update_hasking_h0) {
        return Model.State.create_State((_1_dt__update__tmp_h0).dtor_content, (_1_dt__update__tmp_h0).dtor_status, (_1_dt__update__tmp_h0).dtor_hash, (_1_dt__update__tmp_h0).dtor_examined, (_1_dt__update__tmp_h0).dtor_running, (_1_dt__update__tmp_h0).dtor_phase, (_1_dt__update__tmp_h0).dtor_entry, _2_dt__update_hasking_h0);
      }(_pat_let15_0);
    }((_dafny.ZERO).isLessThan((_pat_let_tv0).dtor_openQuestions));
  }(_pat_let14_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Settle(consts, pre, left, answered) {
      let outcome = TLA.Outcome.Default();
      let _0_before;
      let _1_dt__update__tmp_h0 = PhaseGates.__default.Abs(consts, pre);
      let _2_dt__update_hopenQuestions_h0 = ((!((pre).dtor_asking)) ? (_dafny.ZERO) : (((left) ? (new BigNumber(2)) : (_dafny.ONE))));
      _0_before = Gates.State.create_State((_1_dt__update__tmp_h0).dtor_tlaInput, (_1_dt__update__tmp_h0).dtor_dfyInput, (_1_dt__update__tmp_h0).dtor_tla, (_1_dt__update__tmp_h0).dtor_dafny, (_1_dt__update__tmp_h0).dtor_build, (_1_dt__update__tmp_h0).dtor_phase, (_1_dt__update__tmp_h0).dtor_overrides, _2_dt__update_hopenQuestions_h0, (_1_dt__update__tmp_h0).dtor_answers);
      let _3_after;
      _3_after = Gates.__default.Settle(_0_before, answered);
      if ((_3_after).is_None) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      if ((((_3_after).dtor_value).dtor_answers).isEqualTo((_0_before).dtor_answers)) {
        let _pat_let_tv0 = _3_after;
        outcome = TLA.Outcome.create_Done(function (_pat_let16_0) {
  return function (_4_dt__update__tmp_h1) {
    return function (_pat_let17_0) {
      return function (_5_dt__update_hasking_h0) {
        return Model.State.create_State((_4_dt__update__tmp_h1).dtor_content, (_4_dt__update__tmp_h1).dtor_status, (_4_dt__update__tmp_h1).dtor_hash, (_4_dt__update__tmp_h1).dtor_examined, (_4_dt__update__tmp_h1).dtor_running, (_4_dt__update__tmp_h1).dtor_phase, (_4_dt__update__tmp_h1).dtor_entry, _5_dt__update_hasking_h0);
      }(_pat_let17_0);
    }((_dafny.ZERO).isLessThan(((_pat_let_tv0).dtor_value).dtor_openQuestions));
  }(_pat_let16_0);
}(pre));
        return outcome;
      }
      let _pat_let_tv1 = consts;
      let _pat_let_tv2 = pre;
      let _pat_let_tv3 = consts;
      let _pat_let_tv4 = pre;
      let _pat_let_tv5 = consts;
      let _pat_let_tv6 = pre;
      let _pat_let_tv7 = _3_after;
      outcome = TLA.Outcome.create_Done(function (_pat_let18_0) {
  return function (_6_dt__update__tmp_h2) {
    return function (_pat_let19_0) {
      return function (_7_dt__update_hrunning_h0) {
        return function (_pat_let20_0) {
          return function (_8_dt__update_hexamined_h0) {
            return function (_pat_let21_0) {
              return function (_9_dt__update_hhash_h0) {
                return function (_pat_let22_0) {
                  return function (_10_dt__update_hasking_h1) {
                    return Model.State.create_State((_6_dt__update__tmp_h2).dtor_content, (_6_dt__update__tmp_h2).dtor_status, _9_dt__update_hhash_h0, _8_dt__update_hexamined_h0, _7_dt__update_hrunning_h0, (_6_dt__update__tmp_h2).dtor_phase, (_6_dt__update__tmp_h2).dtor_entry, _10_dt__update_hasking_h1);
                  }(_pat_let22_0);
                }((_dafny.ZERO).isLessThan(((_pat_let_tv7).dtor_value).dtor_openQuestions));
              }(_pat_let21_0);
            }(PhaseGates.__default.Lapsed(_pat_let_tv5, (_pat_let_tv6).dtor_hash));
          }(_pat_let20_0);
        }(PhaseGates.__default.Lapsed(_pat_let_tv3, (_pat_let_tv4).dtor_examined));
      }(_pat_let19_0);
    }(PhaseGates.__default.Lapsed(_pat_let_tv1, (_pat_let_tv2).dtor_running));
  }(_pat_let18_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Lapsed(consts, m) {
      let _0_none = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),(consts).dtor_None).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),(consts).dtor_None);
      let _1_before = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),(consts).dtor_Outdated).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),(consts).dtor_None);
      if (((m).get(_dafny.Seq.UnicodeFromString("tla"))).equals(_0_none)) {
        return m;
      } else {
        return (m).update(_dafny.Seq.UnicodeFromString("tla"), _1_before);
      }
    };
    static StartCheck(consts, pre, c) {
      let outcome = TLA.Outcome.Default();
      let _out0;
      _out0 = PhaseGates.__default.StartCheckStep(consts, pre, c);
      outcome = _out0;
      return outcome;
    }
    static StartCheckStep(consts, pre, c) {
      let outcome = TLA.Outcome.Default();
      if ((!(_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"))).contains(c)) || (!(PhaseGates.__default.Idle(consts, pre, c)))) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _pat_let_tv0 = pre;
      let _pat_let_tv1 = c;
      let _pat_let_tv2 = consts;
      let _pat_let_tv3 = pre;
      let _pat_let_tv4 = c;
      outcome = TLA.Outcome.create_Done(function (_pat_let23_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let24_0) {
      return function (_1_dt__update_hrunning_h0) {
        return Model.State.create_State((_0_dt__update__tmp_h0).dtor_content, (_0_dt__update__tmp_h0).dtor_status, (_0_dt__update__tmp_h0).dtor_hash, (_0_dt__update__tmp_h0).dtor_examined, _1_dt__update_hrunning_h0, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_entry, (_0_dt__update__tmp_h0).dtor_asking);
      }(_pat_let24_0);
    }(((_pat_let_tv0).dtor_running).update(_pat_let_tv1, PhaseGates.__default.Snap(_pat_let_tv2, _pat_let_tv3, _pat_let_tv4)));
  }(_pat_let23_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Idle(consts, s, c) {
      let _0_none = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),(consts).dtor_None).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),(consts).dtor_None);
      return (((s).dtor_running).get(c)).equals(_0_none);
    };
    static StartBuild(consts, pre) {
      let outcome = TLA.Outcome.Default();
      let _out0;
      _out0 = PhaseGates.__default.StartBuildStep(consts, pre);
      outcome = _out0;
      return outcome;
    }
    static StartBuildStep(consts, pre) {
      let outcome = TLA.Outcome.Default();
      if ((!(PhaseGates.__default.Idle(consts, pre, _dafny.Seq.UnicodeFromString("build")))) || ((Gates.__default.StartBuild(PhaseGates.__default.Abs(consts, pre), true)).is_None)) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _pat_let_tv0 = pre;
      let _pat_let_tv1 = consts;
      let _pat_let_tv2 = pre;
      outcome = TLA.Outcome.create_Done(function (_pat_let25_0) {
  return function (_0_dt__update__tmp_h0) {
    return function (_pat_let26_0) {
      return function (_1_dt__update_hrunning_h0) {
        return Model.State.create_State((_0_dt__update__tmp_h0).dtor_content, (_0_dt__update__tmp_h0).dtor_status, (_0_dt__update__tmp_h0).dtor_hash, (_0_dt__update__tmp_h0).dtor_examined, _1_dt__update_hrunning_h0, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_entry, (_0_dt__update__tmp_h0).dtor_asking);
      }(_pat_let26_0);
    }(((_pat_let_tv0).dtor_running).update(_dafny.Seq.UnicodeFromString("build"), PhaseGates.__default.Snap(_pat_let_tv1, _pat_let_tv2, _dafny.Seq.UnicodeFromString("build"))));
  }(_pat_let25_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Recorded(pre, c, v) {
      let _0_dt__update__tmp_h0 = pre;
      let _1_dt__update_hhash_h0 = ((pre).dtor_hash).update(c, ((pre).dtor_running).get(c));
      let _2_dt__update_hstatus_h0 = ((pre).dtor_status).update(c, v);
      return Model.State.create_State((_0_dt__update__tmp_h0).dtor_content, _2_dt__update_hstatus_h0, _1_dt__update_hhash_h0, (_0_dt__update__tmp_h0).dtor_examined, (_0_dt__update__tmp_h0).dtor_running, (_0_dt__update__tmp_h0).dtor_phase, (_0_dt__update__tmp_h0).dtor_entry, (_0_dt__update__tmp_h0).dtor_asking);
    };
    static Ends(c, v) {
      return ((_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla"), _dafny.Seq.UnicodeFromString("dafny"), _dafny.Seq.UnicodeFromString("build"))).contains(c)) && ((_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("failed"), _dafny.Seq.UnicodeFromString("skipped"), ((_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("tla"))) ? (_dafny.Seq.UnicodeFromString("passed")) : (((_dafny.areEqual(c, _dafny.Seq.UnicodeFromString("dafny"))) ? (_dafny.Seq.UnicodeFromString("verified")) : (_dafny.Seq.UnicodeFromString("built"))))))).contains(v));
    };
    static FinishCheck(consts, pre, c, v) {
      let outcome = TLA.Outcome.Default();
      if ((!(PhaseGates.__default.Ends(c, v))) || (PhaseGates.__default.Idle(consts, pre, c))) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _0_post;
      let _out0;
      _out0 = PhaseGates.__default.FinishCheckStep(consts, pre, c, v);
      _0_post = _out0;
      outcome = TLA.Outcome.create_Done(_0_post);
      return outcome;
      return outcome;
    }
    static FinishCheckStep(consts, pre, c, v) {
      let post = Model.State.Default();
      let _0_snapshot;
      _0_snapshot = ((pre).dtor_running).get(c);
      let _1_after;
      _1_after = Gates.__default.Finish(PhaseGates.__default.Abs(consts, pre), PhaseGates.__default.CheckOf(c), PhaseGates.__default.StatusOf(v), PhaseGates.__default.HashOf(consts, _0_snapshot, c));
      let _2_moved;
      _2_moved = !_dafny.areEqual((_1_after).dtor_phase, PhaseGates.__default.PhaseOf((pre).dtor_phase));
      let _3_none;
      _3_none = _dafny.Map.Empty.slice().updateUnsafe(_dafny.Seq.UnicodeFromString("tla"),(consts).dtor_None).updateUnsafe(_dafny.Seq.UnicodeFromString("dfy"),(consts).dtor_None);
      let _4_dt__update__tmp_h0 = PhaseGates.__default.Recorded(pre, c, v);
      let _5_dt__update_hentry_h0 = ((_2_moved) ? (_dafny.Seq.UnicodeFromString("open")) : ((pre).dtor_entry));
      let _6_dt__update_hphase_h0 = ((_2_moved) ? (PhaseGates.__default.PhaseName((_1_after).dtor_phase)) : ((pre).dtor_phase));
      let _7_dt__update_hrunning_h0 = ((pre).dtor_running).update(c, _3_none);
      let _8_dt__update_hexamined_h0 = ((pre).dtor_examined).update(c, _0_snapshot);
      post = Model.State.create_State((_4_dt__update__tmp_h0).dtor_content, (_4_dt__update__tmp_h0).dtor_status, (_4_dt__update__tmp_h0).dtor_hash, _8_dt__update_hexamined_h0, _7_dt__update_hrunning_h0, _6_dt__update_hphase_h0, _5_dt__update_hentry_h0, (_4_dt__update__tmp_h0).dtor_asking);
      return post;
    }
    static CanEnter(p) {
      return (_dafny.Set.fromElements(_dafny.Seq.UnicodeFromString("tla-model"), _dafny.Seq.UnicodeFromString("dafny-refine"), _dafny.Seq.UnicodeFromString("dafny-prove"), _dafny.Seq.UnicodeFromString("dafny-build"), _dafny.Seq.UnicodeFromString("implement"))).contains(p);
    };
    static Enter(consts, pre, p) {
      let outcome = TLA.Outcome.Default();
      if (!(PhaseGates.__default.CanEnter(p))) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _out0;
      _out0 = PhaseGates.__default.EnterStep(consts, pre, p);
      outcome = _out0;
      return outcome;
    }
    static EnterStep(consts, pre, p) {
      let outcome = TLA.Outcome.Default();
      let _0_after;
      _0_after = Gates.__default.Enter(PhaseGates.__default.Abs(consts, pre), PhaseGates.__default.PhaseOf(p), true);
      if ((_0_after).is_None) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _pat_let_tv0 = _0_after;
      let _pat_let_tv1 = _0_after;
      outcome = TLA.Outcome.create_Done(function (_pat_let27_0) {
  return function (_1_dt__update__tmp_h0) {
    return function (_pat_let28_0) {
      return function (_2_dt__update_hentry_h0) {
        return function (_pat_let29_0) {
          return function (_3_dt__update_hphase_h0) {
            return Model.State.create_State((_1_dt__update__tmp_h0).dtor_content, (_1_dt__update__tmp_h0).dtor_status, (_1_dt__update__tmp_h0).dtor_hash, (_1_dt__update__tmp_h0).dtor_examined, (_1_dt__update__tmp_h0).dtor_running, _3_dt__update_hphase_h0, _2_dt__update_hentry_h0, (_1_dt__update__tmp_h0).dtor_asking);
          }(_pat_let29_0);
        }(PhaseGates.__default.PhaseName(((_pat_let_tv1).dtor_value).dtor_phase));
      }(_pat_let28_0);
    }(((_dafny.areEqual(((_pat_let_tv0).dtor_value).dtor_overrides, _dafny.Seq.of())) ? (_dafny.Seq.UnicodeFromString("open")) : (_dafny.Seq.UnicodeFromString("forced"))));
  }(_pat_let27_0);
}(pre));
      return outcome;
      return outcome;
    }
    static Validate(consts, pre, uses) {
      let outcome = TLA.Outcome.Default();
      let _out0;
      _out0 = PhaseGates.__default.ValidateStep(consts, pre, uses);
      outcome = _out0;
      return outcome;
    }
    static ValidateStep(consts, pre, uses) {
      let outcome = TLA.Outcome.Default();
      let _0_after;
      _0_after = Gates.__default.ValidateSpec(PhaseGates.__default.Abs(consts, pre), uses);
      if ((_0_after).is_None) {
        outcome = TLA.Outcome.create_Refused();
        return outcome;
      }
      let _pat_let_tv0 = _0_after;
      outcome = TLA.Outcome.create_Done(function (_pat_let30_0) {
  return function (_1_dt__update__tmp_h0) {
    return function (_pat_let31_0) {
      return function (_2_dt__update_hentry_h0) {
        return function (_pat_let32_0) {
          return function (_3_dt__update_hphase_h0) {
            return Model.State.create_State((_1_dt__update__tmp_h0).dtor_content, (_1_dt__update__tmp_h0).dtor_status, (_1_dt__update__tmp_h0).dtor_hash, (_1_dt__update__tmp_h0).dtor_examined, (_1_dt__update__tmp_h0).dtor_running, _3_dt__update_hphase_h0, _2_dt__update_hentry_h0, (_1_dt__update__tmp_h0).dtor_asking);
          }(_pat_let32_0);
        }(PhaseGates.__default.PhaseName(((_pat_let_tv0).dtor_value).dtor_phase));
      }(_pat_let31_0);
    }(_dafny.Seq.UnicodeFromString("open"));
  }(_pat_let30_0);
}(pre));
      return outcome;
      return outcome;
    }
  };
  return $module;
})(); // end of module PhaseGates
let _module = (function() {
  let $module = {};

  return $module;
})(); // end of module _module
