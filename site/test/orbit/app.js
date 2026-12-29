import { projects } from "./projects.js";

const grid = document.querySelector("#projects");

function card({ name, summary, progress, status }) {
  const section = document.createElement("section");
  section.className = "card";
  section.innerHTML = `<h2>${name}</h2><p>${summary}</p><div class="bar"><i style="width:${progress}%"></i></div><span class="tag">${status}</span>`;
  return section;
}

grid.replaceChildren(...projects.map(card));
