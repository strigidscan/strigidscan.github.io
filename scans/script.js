(function () {
  const RPC = "https://ethereum-rpc.publicnode.com";
  const SEL = { owner: "0x8da5cb5b", name: "0x06fdde03", symbol: "0x95d89b41", baseURI: "0x6c0360eb", decimals: "0x313ce567", supports: "0x01ffc9a7" };
  const ID_1155 = "d9b67a26", ID_721 = "80ac58cd";
  const ZERO = "0x0000000000000000000000000000000000000000";
  const $ = (id) => document.getElementById(id);
  const input = $("addr"), btn = $("go"), statusEl = $("status"), reportEl = $("report");

  async function rpc(method, params) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
    });
    if (res.status === 429) throw new Error("RATE_LIMIT");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const reply = await res.json();
    if (reply.error) { const e = new Error(reply.error.message || "node error"); e.node = true; throw e; }
    return reply.result;
  }
  // A contract that doesn't know a question answers with an error or "0x": treat both as "no answer".
  const call = (to, data) =>
    rpc("eth_call", [{ to, data }, "latest"])
      .then((r) => (r && r !== "0x" ? r : null))
      .catch((e) => { if (e.node) return null; throw e; });

  async function supports(addr, id) {
    const r = await call(addr, SEL.supports + id + "0".repeat(56));
    return !!r && /^0x0{63}1$/.test(r);
  }
  async function detectType(addr) {
    if (await supports(addr, ID_1155)) return "ERC-1155 collection";
    if (await supports(addr, ID_721)) return "ERC-721 collection";
    if (await call(addr, SEL.decimals)) return "ERC-20 token";
    return "unclassified";
  }
  function bytesToText(hex) {
    const b = new Uint8Array((hex.match(/../g) || []).map((h) => parseInt(h, 16)));
    return new TextDecoder().decode(b);
  }
  function decodeString(r) {
    if (!r) return null;
    const hex = r.slice(2);
    try {
      if (hex.length === 64) return bytesToText(hex).replace(/\0+$/, "") || null; // older bytes32 style
      const len = parseInt(hex.slice(64, 128), 16);
      if (!Number.isFinite(len) || len > 2000) return null;
      return bytesToText(hex.slice(128, 128 + len * 2)) || null;
    } catch (e) { return null; }
  }
  const decodeAddress = (r) => ("0x" + r.slice(-40)).toLowerCase();

  async function check(addr) {
    const code = await rpc("eth_getCode", [addr, "latest"]);
    if (!code || code === "0x") return { noContract: true };
    const [type, name, symbol, owner, baseURI] = await Promise.all([
      detectType(addr), call(addr, SEL.name), call(addr, SEL.symbol), call(addr, SEL.owner), call(addr, SEL.baseURI)
    ]);
    const ownerAddr = owner ? decodeAddress(owner) : null;
    let ownerKind = null;
    if (ownerAddr === ZERO) ownerKind = "ownership renounced (zero address)";
    else if (ownerAddr) {
      const oc = await rpc("eth_getCode", [ownerAddr, "latest"]).catch(() => null);
      ownerKind = oc === null ? "type unknown" : oc === "0x" ? "an ordinary wallet" : "a contract (could be a multisig or another control program)";
    }
    const c = code.toLowerCase();
    const impl = c.startsWith("0x363d3d373d3d3d363d73") && c.includes("5af43d82803e903d91602b57fd5bf3") ? "0x" + c.slice(22, 62) : null;
    return { type, name: decodeString(name), symbol: decodeString(symbol), ownerAddr, ownerKind, baseURI: decodeString(baseURI), impl };
  }

  const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);
  function addRow(dl, label, text, linkAddr, suffix) {
    const dt = document.createElement("dt"); dt.textContent = label;
    const dd = document.createElement("dd");
    if (linkAddr && isAddr(linkAddr)) {
      const a = document.createElement("a");
      a.href = "https://etherscan.io/address/" + linkAddr;
      a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = text;
      dd.appendChild(a);
    } else { dd.textContent = text; }
    if (suffix) dd.appendChild(document.createTextNode(suffix));
    dl.append(dt, dd);
  }
  function render(addr, d) {
    reportEl.replaceChildren();
    const h = document.createElement("h2");
    h.textContent = d.name ? d.name + (d.symbol ? " (" + d.symbol + ")" : "") : "Unnamed contract";
    const dl = document.createElement("dl");
    addRow(dl, "Contract", addr.toLowerCase(), addr);
    addRow(dl, "Type", "Reports itself as: " + d.type);
    addRow(dl, "Owner", d.ownerAddr || "No owner() function found", d.ownerAddr && d.ownerAddr !== ZERO ? d.ownerAddr : null, d.ownerAddr ? " - " + d.ownerKind : "");
    let meta = "Not exposed by this contract", flag = "Rule not applicable: no baseURI to check.";
    if (d.baseURI) {
      const ipfs = d.baseURI.startsWith("ipfs://"), ar = d.baseURI.startsWith("ar://");
      meta = ipfs ? "IPFS" : ar ? "Arweave" : "Ordinary web address";
      flag = ipfs || ar
        ? "No flags from the rule checked so far. The owner may still be able to change where the metadata points."
        : "Flag: metadata is on an ordinary web address, which its owner can edit freely.";
    }
    addRow(dl, "Metadata", meta + (d.baseURI ? " · " + d.baseURI : ""));
    addRow(dl, "Proxy", d.impl || "No minimal-proxy pattern found", d.impl, d.impl ? " - minimal proxy, the code lives at this address" : "");
    addRow(dl, "Rule result", flag);
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = "Ethereum mainnet. This reads what the contract says about itself. It does not rate safety and does not yet check what the owner is allowed to change.";
    reportEl.append(h, dl, note);
    reportEl.hidden = false;
  }
  function say(msg) { statusEl.textContent = msg; statusEl.hidden = !msg; }

  async function run() {
    const addr = input.value.trim();
    reportEl.hidden = true;
    if (!isAddr(addr)) { say("That doesn't look like an Ethereum address. It should start with 0x and have 40 more characters."); return; }
    btn.disabled = true; say("Asking the node…");
    try {
      const d = await check(addr);
      if (d.noContract) say("No contract code at this address on Ethereum mainnet. It may be a wallet, or an address from another network.");
      else { say(""); render(addr, d); }
      history.replaceState(null, "", "?c=" + addr.toLowerCase());
    } catch (e) {
      say(e.message === "RATE_LIMIT" ? "The free public node is busy. Wait a few seconds and try again." : "Could not reach the Ethereum node. Check your connection and try again.");
    }
    setTimeout(() => { btn.disabled = false; }, 1500);
  }
  btn.addEventListener("click", run);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  const preset = new URLSearchParams(location.search).get("c");
  if (preset) { input.value = preset; run(); }
})();