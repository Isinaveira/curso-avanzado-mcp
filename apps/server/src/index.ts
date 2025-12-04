import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import axios from "axios";

// Instanciación del Servidor
const server = new McpServer({
  name: "poke-knowledge-base",
  version: "1.0.0"
});

const POKE_API_BASE = "https://pokeapi.co/api/v2";

/**
 * HERRAMIENTA 1: Recuperación de Información de Pokémon
 */
server.registerTool(
  "get_pokemon_info",
  {
    description: "Recupera información detallada (tipos, estadísticas base, peso, altura) de un Pokémon específico por su nombre. Úsala cuando el usuario pregunte por características físicas o de combate.",
    // IMPORTANTE: En registerTool, debemos pasar el esquema Zod dentro de 'inputSchema'
    // y asegurarnos de que sea un z.object completo.
    inputSchema: z.object({
      pokemon_name: z.string().describe("El nombre del Pokémon en minúsculas (ej: pikachu, charizard, mewtwo)")
    })
  },
  async ({ pokemon_name }) => {
    try {
      const cleanName = pokemon_name.toLowerCase().trim();
      const response = await axios.get(`${POKE_API_BASE}/pokemon/${cleanName}`);
      const data = response.data;

      const stats = data.stats.map((s: any) => `${s.stat.name}: ${s.base_stat}`).join(", ");
      const types = data.types.map((t: any) => t.type.name).join("/");
      const abilities = data.abilities.map((a: any) => a.ability.name).join(", ");

      const textResponse = `
      --- DATOS POKÉMON: ${data.name.toUpperCase()} ---
      Tipos: ${types}
      Habilidades: ${abilities}
      Peso: ${data.weight / 10} kg
      Altura: ${data.height / 10} m
      Estadísticas Base: ${stats}
      -----------------------------------------------
      `;

      return {
        content: [{ type: "text", text: textResponse }]
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return {
          content: [{ 
            type: "text", 
            text: `Error: No pude encontrar un Pokémon llamado '${pokemon_name}'. Verifica la ortografía.` 
          }],
          isError: true,
        };
      }
      return {
        content: [{ type: "text", text: "Error interno de conexión con PokeAPI." }],
        isError: true,
      };
    }
  }
);

/**
 * HERRAMIENTA 2: Lógica de Negocio (Análisis de Tipos)
 */
server.registerTool(
  "analyze_type_matchup",
  {
    description: "Calcula la efectividad de un tipo de ataque contra un tipo de defensa. Útil para planear estrategias de combate.",
    inputSchema: z.object({
      attack_type: z.enum(["normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "steel", "dark", "fairy"]).describe("El tipo del movimiento atacante"),
      defense_type: z.string().describe("El tipo del Pokémon defensor")
    })
  },
  async ({ attack_type, defense_type }) => {
    try {
      const typeResp = await axios.get(`${POKE_API_BASE}/type/${attack_type.toLowerCase()}`);
      const relations = typeResp.data.damage_relations;

      let multiplier = 1.0;
      const defense = defense_type.toLowerCase();

      if (relations.double_damage_to.some((t: any) => t.name === defense)) multiplier = 2.0;
      if (relations.half_damage_to.some((t: any) => t.name === defense)) multiplier = 0.5;
      if (relations.no_damage_to.some((t: any) => t.name === defense)) multiplier = 0.0;

      return {
        content: [{ 
          type: "text", 
          text: `Análisis: Un ataque tipo ${attack_type.toUpperCase()} contra un defensor tipo ${defense_type.toUpperCase()} tiene un multiplicador de daño de x${multiplier}.` 
        }]
      };
    } catch (e) {
      return { 
        content: [{ type: "text", text: "Error verificando tipos. Asegúrate de usar tipos válidos en inglés." }],
        isError: true 
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("PokeMCP Server iniciado con registerTool en modo Stdio.");
}

main();