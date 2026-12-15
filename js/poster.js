import { drawQR } from "./common.js";
const url = location.origin + "/";
document.getElementById("purl").textContent = url;
drawQR(document.getElementById("pqr"), url, 240);
document.getElementById("print").onclick = () => window.print();
