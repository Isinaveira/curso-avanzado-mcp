import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import ollama from "ollama";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

// Configuración del Modelo
const MODEL_NAME = "llama3.1"; // Debe coincidir con el modelo descargado

async function runAgent() {
  // 1. Configuración de entrada de usuario (Terminal)
  const rl = readline.createInterface({ input, output });
  // 2. Configuración del Transporte
  // El cliente es quien "lanza" el proceso del servidor.
  const transport = new StdioClientTransport({
    command: "node",
    args: ["../poke-server/dist/index.js"], // Ruta relativa al servidor compilado
  });

  // 3. Inicialización del Cliente MCP
  const client = new Client(
    { name: "Ollama-Poke-Host", version: "1.0.0" },
    { capabilities: {} }
  );

  console.log("🔌 Conectando al servidor MCP...");
  await client.connect(transport);

  // 4. Descubrimiento de Herramientas (Tool Discovery)
  // Preguntamos al servidor qué capacidades tiene.
  const toolsList = await client.listTools();
  console.log(
    `🛠️ Herramientas encontradas: ${toolsList.tools
      .map((t) => t.name)
      .join(", ")}`
  );

  // 5. Adaptador MCP -> Ollama
  // Transformamos la definición de MCP al formato de la API de Ollama
  const ollamaTools = toolsList.tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema, // MCP ya provee el JSON Schema compatible
    },
  }));

  // 6. Interfaz de Chat (Hardcoded para el ejemplo)

  const messages: any[] = [];

  console.log(
    "\n💬¡Chat iniciado! Pregunta sobre pokemon (o escribe 'salir' para terminar)"
  );
  console.log(
    "---------------------------------------------------------------------------"
  );

  while (true) {
    const userQuery = await rl.question("\n 👤 Tú: ");

    if (
      userQuery.toLocaleLowerCase() === "salir" ||
      userQuery.toLocaleLowerCase() === "exit"
    ) {
      console.log("👋 Cerrando conexión...");
      break;
    }

    messages.push({ role: "user", content: userQuery });

    // Paso A: Razonamiento Inicial (Inferencia)
    let response = await ollama.chat({
      model: MODEL_NAME,
      messages: messages,
      tools: ollamaTools, // Inyectamos las herramientas
    });

    if (response.message.tool_calls && response.message.tool_calls.length > 0) {
      console.log(
        `\n🤖 El modelo ha decidido usar ${response.message.tool_calls.length} herramientas.`
      );

      // Es CRÍTICO añadir la respuesta del asistente (con la intención de tool_call) al historial
      messages.push(response.message);

      // Paso C: Ejecución de Herramientas
      for (const toolCall of response.message.tool_calls) {
        const toolName = toolCall.function.name;
        const toolArgs = toolCall.function.arguments;

        console.log(
          `   ⚙️ Ejecutando: ${toolName} args:`,
          JSON.stringify(toolArgs)
        );

        // Delegamos la ejecución al Cliente MCP, que habla con el Servidor vía JSON-RPC
        const result = await client.callTool({
          name: toolName,
          arguments: toolArgs,
        });

        // Procesamos el resultado (asumiendo contenido de texto)
        const outputText = (
          result.content as Array<{ type: string; text: string }>
        )
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("\n");

        console.log(`   ✅ Resultado obtenido del servidor.`);

        // Paso D: Inyección de Resultados al Contexto
        // Añadimos el resultado como un mensaje de rol 'tool'
        messages.push({
          role: "tool",
          content: outputText,
          // Nota: Algunas versiones de API requieren tool_call_id, Ollama suele inferirlo por orden
        });
      }

      // Paso E: Síntesis Final (Segunda Inferencia)
      // El modelo ahora tiene: Pregunta + Intención de Herramienta + Resultado de Herramienta
      // Con esto, genera la respuesta en lenguaje natural.
      const finalResponse = await ollama.chat({
        model: MODEL_NAME,
        messages: messages,
      });

      console.log(`\n🤖 Agente:\n${finalResponse.message.content}`);
      messages.push(finalResponse.message);
    } else {
      // Si el modelo no quiso usar herramientas, imprimimos su respuesta directa
      console.log(`\n🤖 Agente: ${response.message.content}`);
      messages.push(response.message);
    }
  }
  
  // Limpieza
  rl.close();
  await client.close(); // No siempre expuesto en todas las versiones del SDK, usar transport.close() si es necesario
}

runAgent().catch(console.error);
