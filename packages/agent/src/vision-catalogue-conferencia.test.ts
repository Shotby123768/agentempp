/**
 * Conferência da rodada 3 da bateria contra a TACO (11/12/2026). Rótulos e
 * gramas exatamente como saíram em `rodada-3-completa.jsonl`; as janelas são as
 * respostas de `search_food_trgm` do staging (BR) no mesmo dia.
 */
import type { ServiceClient } from '@mpp/db'
import { describe, expect, it, vi } from 'vitest'
import { draftFromVisionItems } from './meal-draft.js'
import { calcMealMacros } from './meal-pipeline.js'
import {
  calcVisionMealWithCatalogueChoice,
  canonicalVisionFoodName,
  eligibleCandidates,
  inheritsCompositeDish,
} from './vision-catalogue-choice.js'
import { applyVisionGramsRange } from './vision-grams-range.js'

type Hit = [number, string, string | null, number, number, number, number, number]
const WINDOWS: Record<string, Hit[]> = {
  'açaí na tigela': [
    [325, 'Açaí, polpa, congelada', 'Frutas e derivados', 0.241379, 58.05, 0.8, 6.21, 3.94],
    [8572, 'Açaí com granola', 'Alimentos preparados', 0.230769, 110, 0.7, 21.5, 3.7],
  ],
  banana: [
    [8562, 'Banana frita', 'Frutas e derivados', 0.5, 213.1, 1.22, 25.47, 13.25],
    [7171, 'Bananas, raw', 'Fruits and Fruit Juices', 0.416667, 89, 1.09, 22.84, 0.33],
    [334, 'Banana, figo, crua', 'Frutas e derivados', 0.375, 105.08, 1.13, 27.8, 0.14],
    [335, 'Banana, maçã, crua', 'Frutas e derivados', 0.375, 86.81, 1.75, 22.34, 0.06],
    [337, 'Banana, ouro, crua', 'Frutas e derivados', 0.375, 112.37, 1.48, 29.34, 0.21],
    [336, 'Banana, nanica, crua', 'Frutas e derivados', 0.352941, 91.53, 1.4, 23.85, 0.12],
    [339, 'Banana, prata, crua', 'Frutas e derivados', 0.352941, 98.25, 1.27, 25.96, 0.07],
    [
      2621,
      'Pepper, banana, raw',
      'Vegetables and Vegetable Products',
      0.352941,
      27,
      1.66,
      5.35,
      0.45,
    ],
  ],
  granola: [
    [8572, 'Açaí com granola', 'Alimentos preparados', 0.470588, 110, 0.7, 21.5, 3.7],
    [358, 'Graviola, crua', 'Frutas e derivados', 0.294118, 61.62, 0.85, 15.84, 0.21],
    [5563, 'Oil, canola', 'Fats and Oils', 0.266667, 884, 0, 0, 100],
    [769, 'Snacks, granola bars, hard, plain', 'Snacks', 0.258065, 471, 10.1, 64.4, 19.8],
    [770, 'Snacks, granola bars, hard, almond', 'Snacks', 0.25, 495, 7.7, 62, 25.5],
    [6373, 'Snacks, granola bites, mixed flavors', 'Snacks', 0.228571, 451, 7.17, 66.27, 17.5],
    [1179, 'Snacks, granola bars, hard, chocolate chip', 'Snacks', 0.216216, 438, 7.3, 72.1, 16.3],
    [
      4873,
      'Cereals ready-to-eat, granola, homemade',
      'Breakfast Cereals',
      0.216216,
      489,
      13.67,
      53.88,
      24.31,
    ],
  ],
  'amêndoas laminadas': [
    [729, 'Amêndoa, torrada, salgada', 'Nozes e sementes', 0.25, 580.75, 18.55, 29.55, 47.32],
    [721, 'Paçoca, amendoim', 'Leguminosas e derivados', 0.214286, 486.93, 16, 52.38, 26.08],
    [699, 'Amendoim, grão, cru', 'Leguminosas e derivados', 0.2, 544.05, 27.19, 20.31, 43.85],
  ],
  'coco ralado': [
    [732, 'Coco, cru', 'Nozes e sementes', 0.333333, 406.49, 3.69, 10.4, 41.98],
    [2446, 'Cornsalad, raw', 'Vegetables and Vegetable Products', 0.3, 21, 2, 3.6, 0.4],
    [623, 'Coco, água de', 'Bebidas (alcoólicas e não alcoólicas)', 0.25, 21.51, 0, 5.28, 0],
    [650, 'Maria mole, coco queimado', 'Produtos açucarados', 0.241379, 306.63, 3.93, 75.06, 0.09],
    [
      666,
      'Leite, de coco',
      'Outros alimentos industrializados',
      0.238095,
      166.16,
      1.01,
      2.19,
      18.36,
    ],
    [711, 'Feijão, rajado, cozido', 'Leguminosas e derivados', 0.230769, 84.7, 5.54, 15.27, 0.4],
    [3396, 'Nuts, coconut meat, raw', 'Nut and Seed Products', 0.222222, 354, 3.33, 15.23, 33.49],
    [174, 'Bolo, pronto, coco', 'Cereais e derivados', 0.208333, 333.44, 5.67, 52.28, 11.3],
  ],
  'arroz biryani': [
    [673, 'Bolinho de arroz', 'Alimentos preparados', 0.291667, 273.51, 8.04, 41.68, 8.29],
    [669, 'Arroz carreteiro', 'Alimentos preparados', 0.25, 153.77, 10.83, 11.58, 7.12],
    [161, 'Arroz, tipo 1, cru', 'Cereais e derivados', 0.24, 357.79, 7.16, 78.76, 0.34],
    [163, 'Arroz, tipo 2, cru', 'Cereais e derivados', 0.24, 358.12, 7.24, 78.88, 0.28],
    [184, 'Creme de arroz, pó', 'Cereais e derivados', 0.230769, 386, 7.03, 83.87, 1.23],
    [159, 'Arroz, integral, cru', 'Cereais e derivados', 0.222222, 359.68, 7.32, 77.45, 1.86],
    [160, 'Arroz, tipo 1, cozido', 'Cereais e derivados', 0.214286, 128.26, 2.52, 28.06, 0.23],
    [162, 'Arroz, tipo 2, cozido', 'Cereais e derivados', 0.214286, 130.12, 2.57, 28.19, 0.36],
  ],
  'ovo cozido': [
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.466667, 77.58, 1.53, 18.85, 0.11],
    [269, 'Chuchu, cozido', 'Verduras, hortaliças e derivados', 0.4375, 18.54, 0.41, 4.79, 0],
    [736, 'Pinhão, cozido', 'Nozes e sementes', 0.388889, 174.37, 2.98, 43.92, 0.75],
    [439, 'Corimbatá, cozido', 'Pescados e frutos do mar', 0.368421, 238.7, 20.13, 0, 16.93],
    [257, 'Brócolis, cozido', 'Verduras, hortaliças e derivados', 0.35, 24.64, 2.13, 4.37, 0.46],
    [436, 'Caranguejo, cozido', 'Pescados e frutos do mar', 0.333333, 82.72, 18.48, 0, 0.42],
    [707, 'Feijão, jalo, cozido', 'Leguminosas e derivados', 0.304348, 92.74, 6.14, 16.5, 0.51],
    [715, 'Feijão, roxo, cozido', 'Leguminosas e derivados', 0.304348, 76.89, 5.72, 12.91, 0.54],
  ],
  'queijo paneer': [
    [610, 'Queijo, parmesão', 'Leite e derivados', 0.428571, 452.96, 35.55, 1.66, 33.53],
    [613, 'Queijo, prato', 'Leite e derivados', 0.421053, 359.88, 22.66, 1.88, 29.11],
    [
      298,
      'Pão, de queijo, cru',
      'Verduras, hortaliças e derivados',
      0.391304,
      294.54,
      3.65,
      38.51,
      13.99,
    ],
    [611, 'Queijo, pasteurizado', 'Leite e derivados', 0.36, 303.08, 9.36, 5.68, 27.44],
    [214, 'Pastel, de queijo, cru', 'Cereais e derivados', 0.346154, 308.47, 9.85, 45.95, 9.63],
    [
      297,
      'Pão, de queijo, assado',
      'Verduras, hortaliças e derivados',
      0.346154,
      363.08,
      5.12,
      34.24,
      24.57,
    ],
    [615, 'Queijo, ricota', 'Leite e derivados', 0.333333, 139.73, 12.6, 3.79, 8.11],
    [215, 'Pastel, de queijo, frito', 'Cereais e derivados', 0.321429, 422.11, 8.71, 48.13, 22.67],
  ],
  'molho raita (iogurte temperado)': [
    [599, 'Iogurte, sabor morango', 'Leite e derivados', 0.238095, 69.57, 2.71, 9.69, 2.33],
    [
      316,
      'Tomate, molho industrializado',
      'Verduras, hortaliças e derivados',
      0.229167,
      38.45,
      1.38,
      7.71,
      0.9,
    ],
    [598, 'Iogurte, natural, desnatado', 'Leite e derivados', 0.222222, 41.49, 3.83, 5.77, 0.32],
    [155, 'iogurte kumis', 'lacteos', 0.222222, 83.33, 3.33, 9.58, 3.33],
    [597, 'Iogurte, natural', 'Leite e derivados', 0.210526, 51.49, 4.06, 1.92, 3.04],
  ],
  'iogurte natural': [
    [597, 'Iogurte, natural', 'Leite e derivados', 1.0, 51.49, 4.06, 1.92, 3.04],
    [598, 'Iogurte, natural, desnatado', 'Leite e derivados', 0.64, 41.49, 3.83, 5.77, 0.32],
    [155, 'iogurte kumis', 'lacteos', 0.363636, 83.33, 3.33, 9.58, 3.33],
    [599, 'Iogurte, sabor morango', 'Leite e derivados', 0.266667, 69.57, 2.71, 9.69, 2.33],
    [600, 'Iogurte, sabor pêssego', 'Leite e derivados', 0.266667, 67.85, 2.53, 9.43, 2.34],
    [647, 'Geléia, mocotó, natural', 'Produtos açucarados', 0.266667, 106.09, 2.13, 24.23, 0.07],
  ],
  'queijo minas frescal': [
    [607, 'Queijo, minas, frescal', 'Leite e derivados', 1.0, 264.27, 17.41, 3.24, 20.18],
    [608, 'Queijo, minas, meia cura', 'Leite e derivados', 0.433333, 320.72, 21.21, 3.57, 24.61],
    [609, 'Queijo, mozarela', 'Leite e derivados', 0.275862, 329.87, 22.65, 3.05, 25.18],
    [8540, 'queijo mussarela', 'Leite e derivados', 0.266667, 329.87, 22.65, 3.05, 25.18],
    [8541, 'queijo mussarela', 'Dairy and Egg Products', 0.266667, 318, 21.6, 2.47, 24.64],
    [613, 'Queijo, prato', 'Leite e derivados', 0.259259, 359.88, 22.66, 1.88, 29.11],
    [215, 'Pastel, de queijo, frito', 'Cereais e derivados', 0.257143, 422.11, 8.71, 48.13, 22.67],
    [615, 'Queijo, ricota', 'Leite e derivados', 0.25, 139.73, 12.6, 3.79, 8.11],
  ],
  'cebola roxa crua': [
    [264, 'Cebola, crua', 'Verduras, hortaliças e derivados', 0.6875, 39.42, 1.71, 8.85, 0.08],
    [
      237,
      'Alface, roxa, crua',
      'Verduras, hortaliças e derivados',
      0.434783,
      12.72,
      0.91,
      2.49,
      0.19,
    ],
    [265, 'Cebolinha, crua', 'Verduras, hortaliças e derivados', 0.428571, 19.52, 1.87, 3.37, 0.35],
    [406, 'Romã, crua', 'Frutas e derivados', 0.368421, 55.74, 0.4, 15.11, 0],
    [347, 'Carambola, crua', 'Frutas e derivados', 0.363636, 45.74, 0.87, 11.48, 0.18],
    [309, 'Rúcula, crua', 'Verduras, hortaliças e derivados', 0.333333, 13.13, 1.77, 2.22, 0.11],
    [326, 'Acerola, crua', 'Frutas e derivados', 0.318182, 33.46, 0.91, 7.97, 0.21],
    [358, 'Graviola, crua', 'Frutas e derivados', 0.304348, 61.62, 0.85, 15.84, 0.21],
  ],
  'pimenta verde': [
    [
      301,
      'Pimentão, verde, cru',
      'Verduras, hortaliças e derivados',
      0.65,
      21.29,
      1.05,
      4.89,
      0.15,
    ],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.384615,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [
      694,
      'Tucupi, com pimenta-de-cheiro',
      'Alimentos preparados',
      0.272727,
      27.18,
      2.06,
      4.74,
      0.28,
    ],
    [1786, 'Pimento, canned', 'Vegetables and Vegetable Products', 0.26087, 23, 1.1, 5.1, 0.3],
    [201, 'Milho, verde, cru', 'Cereais e derivados', 0.25, 138.17, 6.59, 28.56, 0.61],
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      0.25,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [186, 'Curau, milho verde', 'Cereais e derivados', 0.230769, 78.43, 2.36, 13.94, 1.64],
    [
      187,
      'Curau, milho verde, mistura para',
      'Cereais e derivados',
      0.205882,
      402.29,
      2.22,
      79.82,
      13.37,
    ],
  ],
  'pimenta verde cru': [
    [
      301,
      'Pimentão, verde, cru',
      'Verduras, hortaliças e derivados',
      0.85,
      21.29,
      1.05,
      4.89,
      0.15,
    ],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.538462,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [201, 'Milho, verde, cru', 'Cereais e derivados', 0.416667, 138.17, 6.59, 28.56, 0.61],
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      0.392857,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [461, 'Pintado, cru', 'Pescados e frutos do mar', 0.304348, 91.08, 18.56, 0, 1.31],
    [
      694,
      'Tucupi, com pimenta-de-cheiro',
      'Alimentos preparados',
      0.277778,
      27.18,
      2.06,
      4.74,
      0.28,
    ],
    [1786, 'Pimento, canned', 'Vegetables and Vegetable Products', 0.269231, 23, 1.1, 5.1, 0.3],
    [186, 'Curau, milho verde', 'Cereais e derivados', 0.241379, 78.43, 2.36, 13.94, 1.64],
  ],
  'peixe cozido ou banana-da-terra cozida': [
    [332, 'Banana, da terra, crua', 'Frutas e derivados', 0.444444, 128.02, 1.43, 33.67, 0.24],
    [
      254,
      'Beterraba, cozida',
      'Verduras, hortaliças e derivados',
      0.289474,
      32.15,
      1.29,
      7.23,
      0.09,
    ],
    [
      245,
      'Batata, doce, cozida',
      'Verduras, hortaliças e derivados',
      0.25,
      76.76,
      0.64,
      18.42,
      0.09,
    ],
    [
      527,
      'Carne, bovina, peito, sem gordura, cozido',
      'Carnes e derivados',
      0.232143,
      338.47,
      22.25,
      0,
      26.99,
    ],
    [
      204,
      'Pamonha, barra para cozimento, pré-cozida',
      'Cereais e derivados',
      0.230769,
      171.22,
      2.55,
      30.68,
      4.85,
    ],
    [337, 'Banana, ouro, crua', 'Frutas e derivados', 0.230769, 112.37, 1.48, 29.34, 0.21],
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.228571, 77.58, 1.53, 18.85, 0.11],
    [367, 'Laranja, da terra, crua', 'Frutas e derivados', 0.227273, 51.47, 1.08, 12.86, 0.19],
  ],
  'peixe cozido': [
    [736, 'Pinhão, cozido', 'Nozes e sementes', 0.421053, 174.37, 2.98, 43.92, 0.75],
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.411765, 77.58, 1.53, 18.85, 0.11],
    [269, 'Chuchu, cozido', 'Verduras, hortaliças e derivados', 0.388889, 18.54, 0.41, 4.79, 0],
    [439, 'Corimbatá, cozido', 'Pescados e frutos do mar', 0.333333, 238.7, 20.13, 0, 16.93],
    [
      557,
      'Frango, peito, sem pele, cozido',
      'Carnes e derivados',
      0.333333,
      162.87,
      31.47,
      0,
      3.16,
    ],
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 0.32, 77.03, 4.48, 14.01, 0.54],
    [
      257,
      'Brócolis, cozido',
      'Verduras, hortaliças e derivados',
      0.318182,
      24.64,
      2.13,
      4.37,
      0.46,
    ],
    [436, 'Caranguejo, cozido', 'Pescados e frutos do mar', 0.304348, 82.72, 18.48, 0, 0.42],
  ],
  'tomate cozido': [
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.388889, 77.58, 1.53, 18.85, 0.11],
    [269, 'Chuchu, cozido', 'Verduras, hortaliças e derivados', 0.368421, 18.54, 0.41, 4.79, 0],
    [317, 'Tomate, purê', 'Verduras, hortaliças e derivados', 0.368421, 27.94, 1.36, 6.89, 0],
    [
      314,
      'Tomate, com semente, cru',
      'Verduras, hortaliças e derivados',
      0.346154,
      15.34,
      1.1,
      3.14,
      0.17,
    ],
    [318, 'Tomate, salada', 'Verduras, hortaliças e derivados', 0.333333, 20.55, 0.81, 5.12, 0],
    [736, 'Pinhão, cozido', 'Nozes e sementes', 0.333333, 174.37, 2.98, 43.92, 0.75],
    [
      315,
      'Tomate, extrato',
      'Verduras, hortaliças e derivados',
      0.318182,
      60.93,
      2.43,
      14.96,
      0.19,
    ],
    [439, 'Corimbatá, cozido', 'Pescados e frutos do mar', 0.318182, 238.7, 20.13, 0, 16.93],
  ],
  'pimentão amarelo cozido': [
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      0.666667,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [736, 'Pinhão, cozido', 'Nozes e sementes', 0.357143, 174.37, 2.98, 43.92, 0.75],
    [
      301,
      'Pimentão, verde, cru',
      'Verduras, hortaliças e derivados',
      0.30303,
      21.29,
      1.05,
      4.89,
      0.15,
    ],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.277778,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [707, 'Feijão, jalo, cozido', 'Leguminosas e derivados', 0.264706, 92.74, 6.14, 16.5, 0.51],
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 0.257143, 77.03, 4.48, 14.01, 0.54],
    [
      433,
      'Camarão, Rio Grande, grande, cozido',
      'Pescados e frutos do mar',
      0.25641,
      90.01,
      18.97,
      0,
      1,
    ],
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.25, 77.58, 1.53, 18.85, 0.11],
  ],
  'pimentão amarelo cru': [
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      1.0,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [
      301,
      'Pimentão, verde, cru',
      'Verduras, hortaliças e derivados',
      0.481481,
      21.29,
      1.05,
      4.89,
      0.15,
    ],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.433333,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [461, 'Pintado, cru', 'Pescados e frutos do mar', 0.269231, 91.08, 18.56, 0, 1.31],
    [699, 'Amendoim, grão, cru', 'Leguminosas e derivados', 0.258065, 544.05, 27.19, 20.31, 43.85],
    [1786, 'Pimento, canned', 'Vegetables and Vegetable Products', 0.241379, 23, 1.1, 5.1, 0.3],
    [232, 'Agrião, cru', 'Verduras, hortaliças e derivados', 0.230769, 16.58, 2.69, 2.25, 0.24],
    [383, 'Mamão, Papaia, cru', 'Frutas e derivados', 0.225806, 40.16, 0.46, 10.44, 0.12],
  ],
  'pimentão verde cozido': [
    [
      301,
      'Pimentão, verde, cru',
      'Verduras, hortaliças e derivados',
      0.64,
      21.29,
      1.05,
      4.89,
      0.15,
    ],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.419355,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [736, 'Pinhão, cozido', 'Nozes e sementes', 0.384615, 174.37, 2.98, 43.92, 0.75],
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      0.30303,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 0.272727, 77.03, 4.48, 14.01, 0.54],
    [259, 'Cará, cozido', 'Verduras, hortaliças e derivados', 0.269231, 77.58, 1.53, 18.85, 0.11],
    [269, 'Chuchu, cozido', 'Verduras, hortaliças e derivados', 0.259259, 18.54, 0.41, 4.79, 0],
    [219, 'Polenta, pré-cozida', 'Cereais e derivados', 0.25, 102.74, 2.29, 23.31, 0.3],
  ],
  'pimentão verde cru': [
    [301, 'Pimentão, verde, cru', 'Verduras, hortaliças e derivados', 1.0, 21.29, 1.05, 4.89, 0.15],
    [
      302,
      'Pimentão, vermelho, cru',
      'Verduras, hortaliças e derivados',
      0.64,
      23.28,
      1.04,
      5.47,
      0.15,
    ],
    [
      300,
      'Pimentão, amarelo, cru',
      'Verduras, hortaliças e derivados',
      0.481481,
      27.93,
      1.22,
      5.96,
      0.44,
    ],
    [201, 'Milho, verde, cru', 'Cereais e derivados', 0.4, 138.17, 6.59, 28.56, 0.61],
    [461, 'Pintado, cru', 'Pescados e frutos do mar', 0.291667, 91.08, 18.56, 0, 1.31],
    [1786, 'Pimento, canned', 'Vegetables and Vegetable Products', 0.259259, 23, 1.1, 5.1, 0.3],
    [
      694,
      'Tucupi, com pimenta-de-cheiro',
      'Alimentos preparados',
      0.236842,
      27.18,
      2.06,
      4.74,
      0.28,
    ],
    [186, 'Curau, milho verde', 'Cereais e derivados', 0.233333, 78.43, 2.36, 13.94, 1.64],
  ],
  'molho de moqueca': [
    [8569, 'Moqueca baiana', 'Alimentos preparados', 0.363636, 130.13, 13.62, 1.66, 7.54],
    [8571, 'Moqueca capixaba', 'Alimentos preparados', 0.333333, 100.52, 14.34, 1.75, 3.66],
    [678, 'Cuxá, molho', 'Alimentos preparados', 0.3, 80.09, 5.64, 5.74, 3.59],
    [648, 'Glicose de milho', 'Produtos açucarados', 0.230769, 292.12, 0, 79.38, 0],
    [8565, 'Queijo de coalho', 'Laticínios', 0.230769, 373, 24.48, 0.68, 30.28],
    [
      722,
      'Pé-de-moleque, amendoim',
      'Leguminosas e derivados',
      0.225806,
      503.19,
      13.16,
      54.73,
      28.05,
    ],
    [185, 'Creme de milho, pó', 'Cereais e derivados', 0.222222, 333.03, 4.82, 86.15, 1.64],
    [675, 'Charuto, de repolho', 'Alimentos preparados', 0.214286, 78.23, 6.78, 10.13, 1.12],
  ],
  feijoada: [
    [33, 'Feijoada', 'Alimentos preparados', 1.0, 116.93, 8.67, 11.64, 6.48],
    [8573, 'Feijoada caseira', 'Alimentos preparados', 0.529412, 152.0, 8.6, 10.5, 8.6],
    [1403, 'Feijoa, raw', 'Fruits and Fruit Juices', 0.428571, 61.0, 0.71, 15.21, 0.42],
    [8570, 'Tutu de feijão', 'Alimentos preparados', 0.2, 123.76, 5.41, 22.34, 1.64],
  ],
  'feijoada (feijão preto com carnes e linguiça)': [
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 0.340909, 77.03, 4.48, 14.01, 0.54],
    [710, 'Feijão, preto, cru', 'Leguminosas e derivados', 0.333333, 323.57, 21.34, 58.75, 1.24],
    [703, 'Feijão, carioca, cozido', 'Leguminosas e derivados', 0.25, 76.42, 4.78, 13.59, 0.54],
    [8573, 'Feijoada caseira', 'Alimentos preparados', 0.244444, 152.0, 8.6, 10.5, 8.6],
    [704, 'Feijão, carioca, cru', 'Leguminosas e derivados', 0.23913, 329.03, 19.98, 61.22, 1.26],
    [572, 'Lingüiça, porco, grelhada', 'Carnes e derivados', 0.235294, 296.49, 23.17, 0.0, 21.9],
    [33, 'Feijoada', 'Alimentos preparados', 0.230769, 116.93, 8.67, 11.64, 6.48],
    [569, 'Lingüiça, frango, grelhada', 'Carnes e derivados', 0.230769, 243.66, 18.19, 0.0, 18.4],
  ],
  'feijoada (feijao preto': [
    [710, 'Feijão, preto, cru', 'Leguminosas e derivados', 0.590909, 323.57, 21.34, 58.75, 1.24],
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 0.52, 77.03, 4.48, 14.01, 0.54],
    [33, 'Feijoada', 'Alimentos preparados', 0.5, 116.93, 8.67, 11.64, 6.48],
    [8573, 'Feijoada caseira', 'Alimentos preparados', 0.346154, 152.0, 8.6, 10.5, 8.6],
    [
      282,
      'Feijão, broto, cru',
      'Verduras, hortaliças e derivados',
      0.296296,
      38.72,
      4.17,
      7.76,
      0.1,
    ],
    [8570, 'Tutu de feijão', 'Alimentos preparados', 0.269231, 123.76, 5.41, 22.34, 1.64],
    [1403, 'Feijoa, raw', 'Fruits and Fruit Juices', 0.26087, 61.0, 0.71, 15.21, 0.42],
    [708, 'Feijão, jalo, cru', 'Leguminosas e derivados', 0.259259, 327.91, 20.1, 61.48, 0.95],
  ],
  'feijão, preto, cozido': [
    [709, 'Feijão, preto, cozido', 'Leguminosas e derivados', 1.0, 77.03, 4.48, 14.01, 0.54],
  ],
  'carne da feijoada': [
    [33, 'Feijoada', 'Alimentos preparados', 0.529412, 116.93, 8.67, 11.64, 6.48],
    [8573, 'Feijoada caseira', 'Alimentos preparados', 0.478261, 152.0, 8.6, 10.5, 8.6],
    [1403, 'Feijoa, raw', 'Fruits and Fruit Juices', 0.272727, 61.0, 0.71, 15.21, 0.42],
    [213, 'Pastel, de carne, frito', 'Cereais e derivados', 0.258065, 388.37, 10.1, 43.77, 20.14],
    [537, 'Croquete, de carne, frito', 'Carnes e derivados', 0.25, 346.74, 16.86, 18.15, 22.67],
    [704, 'Feijão, carioca, cru', 'Leguminosas e derivados', 0.25, 329.03, 19.98, 61.22, 1.26],
    [212, 'Pastel, de carne, cru', 'Cereais e derivados', 0.241379, 288.7, 10.74, 42.02, 8.79],
    [536, 'Croquete, de carne, cru', 'Carnes e derivados', 0.241379, 245.77, 12.04, 13.95, 15.56],
  ],
}

/** Linhas do `food_db` do staging buscadas pelo nome exato. */
const ROWS: Array<Record<string, unknown>> = [
  {
    id: 324,
    name_pt: 'Açaí, polpa, com xarope de guaraná e glucose',
    kcal_per_100g: 110.3,
    protein_g: 0.72,
    carbs_g: 21.46,
    fat_g: 3.66,
    country_code: 'BR',
    is_verified: true,
  },
  // Gravada no staging em 11/12 (migração 20261211150000).
  {
    id: 33,
    name_pt: 'Feijoada',
    kcal_per_100g: 116.93,
    protein_g: 8.67,
    carbs_g: 11.64,
    fat_g: 6.48,
    country_code: 'BR',
    is_verified: true,
  },
  {
    id: 121,
    name_pt: 'granola',
    kcal_per_100g: 470.0,
    protein_g: 10.0,
    carbs_g: 62.0,
    fat_g: 20.0,
    country_code: 'BR',
    is_verified: false,
  },
  {
    id: 4873,
    name_pt: 'Cereals ready-to-eat, granola, homemade',
    kcal_per_100g: 489.0,
    protein_g: 13.67,
    carbs_g: 53.88,
    fat_g: 24.31,
    country_code: 'US',
    is_verified: true,
  },
  {
    id: 597,
    name_pt: 'Iogurte, natural',
    kcal_per_100g: 51.49,
    protein_g: 4.06,
    carbs_g: 1.92,
    fat_g: 3.04,
    country_code: 'BR',
    is_verified: true,
  },
  {
    id: 607,
    name_pt: 'Queijo, minas, frescal',
    kcal_per_100g: 264.27,
    protein_g: 17.41,
    carbs_g: 3.24,
    fat_g: 20.18,
    country_code: 'BR',
    is_verified: true,
  },
]
const EXACT_COLUMNS = 'id, name_pt, kcal_per_100g, protein_g, carbs_g, fat_g'

function staging(correction?: Record<string, unknown>): ServiceClient {
  const chain = (rows: unknown[]): unknown => {
    const obj: Record<string, unknown> = { data: rows, error: null }
    for (const m of [
      'select',
      'eq',
      'ilike',
      'gte',
      'gt',
      'lt',
      'neq',
      'in',
      'or',
      'order',
      'limit',
    ])
      obj[m] = () => chain(rows)
    // biome-ignore lint/suspicious/noThenProperty: thenable query builder fake, as in the goldens
    obj.then = (cb: (v: { data: unknown; error: null }) => unknown) =>
      Promise.resolve(cb({ data: rows, error: null }))
    return obj
  }
  /** Só a consulta por nome exato filtra de verdade; o resto devolve vazio. */
  const exact = (rows: Array<Record<string, unknown>>) => {
    const query = {
      ilike: (_column: string, value: string) =>
        exact(rows.filter((r) => String(r.name_pt).toLowerCase() === value.toLowerCase())),
      eq: (column: string, value: unknown) => exact(rows.filter((r) => r[column] === value)),
      limit: async () => ({ data: rows, error: null }),
    }
    return query
  }
  return {
    rpc: async (_fn: string, params: { search_term: string }) => ({
      data: (WINDOWS[params.search_term.toLowerCase().trim()] ?? []).map(
        ([id, name_pt, category, similarity, kcal, protein, carbs, fat]) => ({
          id,
          name_pt,
          category,
          country_code: 'BR',
          similarity,
          kcal_per_100g: kcal,
          protein_g: protein,
          carbs_g: carbs,
          fat_g: fat,
          fiber_g: null,
        }),
      ),
      error: null,
    }),
    from: (table: string) => {
      if (table === 'product_events') return { insert: () => chain([]) }
      if (table === 'user_food_corrections') return chain(correction ? [correction] : [])
      if (table === 'food_db') {
        const base = chain([]) as Record<string, unknown>
        return {
          ...base,
          select: (columns: string) => (columns === EXACT_COLUMNS ? exact(ROWS) : chain([])),
        }
      }
      return chain([])
    },
  } as unknown as ServiceClient
}

const consumed = { consumptionPolicy: 'consumed-meal-v1' as const }
const engine = async (food_name: string, quantity_g: number) =>
  (await calcMealMacros(staging(), [{ food_name, quantity_g }], 'BR', undefined, consumed)).items[0]
/** A leitura passa pelo caminho da foto; a IA responde "nenhum serve", como na bateria. */
const photo = async (food_name: string, quantity_g: number) => {
  const run = await calcVisionMealWithCatalogueChoice(
    staging(),
    [{ food_name, quantity_g }],
    'BR',
    undefined,
    consumed,
    async () => ({ id: null }),
  )
  return { item: run.result.items[0], choice: run.choices[0] }
}

describe('acai.jpg — granola 30 g não herda "Açaí com granola"', () => {
  it('o motor sozinho casa o prato composto (o erro)', async () => {
    expect((await engine('granola', 30))?.matched_taco_id).toBe(8572)
  })

  it('o caminho da foto usa a granola VERIFICADA do catálogo (489 kcal/100 g)', async () => {
    const { item, choice } = await photo('granola', 30)
    expect(choice?.decision).toBe('equivalent')
    expect(item?.matched_taco_id).toBe(4873)
    expect(item?.kcal).toBeCloseTo(146.7, 0)
  })

  it('nunca grava a linha não verificada (o banco recusaria a refeição)', async () => {
    expect((await photo('granola', 30)).item?.matched_taco_id).not.toBe(121)
  })

  it('só recusa quando o item é o acompanhamento, nunca o prato', () => {
    expect(inheritsCompositeDish('granola', 'Açaí com granola')).toBe(true)
    expect(inheritsCompositeDish('açaí na tigela', 'Açaí com granola')).toBe(false)
    expect(inheritsCompositeDish('arroz', 'Arroz com feijão')).toBe(false)
    expect(inheritsCompositeDish('queijo', 'Pão, de queijo, assado')).toBe(false)
    expect(inheritsCompositeDish('feijão com arroz', 'Arroz com feijão')).toBe(false)
    expect(inheritsCompositeDish('leite com café', 'Café com leite')).toBe(false)
  })
})

// Decisão do Eduardo (11/12/2026): açaí de tigela é o adoçado. A busca não
// oferece essa linha, e a polpa pura dava 203 kcal nos 350 g da foto.
describe('acai.jpg — "açaí na tigela" 350 g usa a polpa com xarope (TACO4:167)', () => {
  it.each([
    'açaí na tigela',
    'creme de açaí',
    'açaí',
  ])('"%s" vira a linha 324, 386 kcal, sem perguntar à IA', async (label) => {
    const chooser = vi.fn(async () => ({ id: 325 }))
    const run = await calcVisionMealWithCatalogueChoice(
      staging(),
      [{ food_name: label, quantity_g: 350 }],
      'BR',
      undefined,
      consumed,
      chooser,
    )
    expect(run.choices[0]?.decision).toBe('equivalent')
    expect(run.result.items[0]?.matched_taco_id).toBe(324)
    expect(run.result.items[0]?.kcal).toBeCloseTo(386, 0)
    expect(chooser).not.toHaveBeenCalled()
  })

  it.each([
    'polpa de açaí',
    'polpa de açaí congelada',
    'açaí sem açúcar',
    'açaí zero',
    'açaí puro',
    'açaí com granola',
    'açaí com banana',
    'suco de açaí',
    'sorvete de açaí',
  ])('"%s" não vira o açaí com xarope', async (label) => {
    expect((await photo(label, 350)).item?.matched_taco_id).not.toBe(324)
  })
})

describe('moqueca.jpg e biryani-ovo.jpg — legume não vira prato genérico', () => {
  it.each([
    ['pimentão amarelo cozido', 300, 13.97],
    ['pimentão verde cozido', 301, 10.65],
  ])('%s 50 g usa a linha crua da TACO', async (label, id, kcal) => {
    expect((await engine(label, 50))?.matched_taco_name).toBe('[estimativa prato_genérico]')
    const { item, choice } = await photo(label, 50)
    expect(choice?.decision).toBe('raw_row')
    expect(item?.matched_taco_id).toBe(id)
    expect(item?.kcal).toBeCloseTo(kcal, 0)
  })

  it('pimenta verde crua 5 g: sem linha própria, densidade de legume (não pimentão)', async () => {
    const { item, choice } = await photo('pimenta verde crua', 5)
    expect(choice?.decision).toBe('vegetable_estimate')
    expect(item?.matched_taco_id).toBeNull()
    expect(item?.kcal).toBeCloseTo(1.5, 1)
  })

  it.each([
    'pimentão empanado',
    'pimentão recheado',
    'salada de legumes com maionese',
  ])('%s não é legume simples: a regra não mexe', async (label) => {
    expect((await photo(label, 100)).choice?.decision).not.toMatch(/raw_row|vegetable_estimate/)
  })
})

describe('biryani-ovo.jpg — paneer e raita', () => {
  it('queijo paneer ralado 20 g não é parmesão', async () => {
    expect((await engine('queijo paneer', 20))?.matched_taco_id).toBe(610)
    const { item, choice } = await photo('queijo paneer ralado', 20)
    expect(choice?.decision).toBe('equivalent')
    expect(item?.matched_taco_id).toBe(607)
    expect(item?.kcal).toBeCloseTo(52.9, 0)
  })

  it('molho raita (iogurte temperado) 100 g é iogurte, não fruta', async () => {
    expect((await engine('molho raita (iogurte temperado)', 100))?.matched_taco_name).toBe(
      '[estimativa fruta]',
    )
    const { item, choice } = await photo('molho raita (iogurte temperado)', 100)
    expect(choice?.decision).toBe('equivalent')
    expect(item?.matched_taco_id).toBe(597)
    expect(item?.kcal).toBeCloseTo(51.5, 0)
  })

  it('um prato que leva paneer não vira queijo puro', async () => {
    expect((await photo('paneer tikka masala', 200)).choice?.decision).not.toBe('equivalent')
  })
})

describe('moqueca.jpg — "peixe cozido ou banana-da-terra cozida" 400 g', () => {
  const label = 'peixe cozido ou banana-da-terra cozida'

  it('o valor provisório é o da primeira alternativa, não "fruta"', async () => {
    const { item, choice } = await photo(label, 400)
    expect(choice?.decision).toBe('ambiguous_name')
    expect(item?.matched_taco_name).toBe('[estimativa peixe]')
    expect(item?.kcal).toBeCloseTo(520, 0)
  })

  it.each([0, 0.95])('vira pergunta com confiança %s', (confidence) => {
    const [draft] = draftFromVisionItems(
      [{ name: label, quantity_g_estimate: 400, confidence }],
      0.6,
    )
    expect(draft?.review_reason).toBe('low_confidence')
  })

  it('"mais ou menos" não é alternativa', () => {
    const [draft] = draftFromVisionItems(
      [{ name: 'arroz mais ou menos', quantity_g_estimate: 100, confidence: 0.9 }],
      0.6,
    )
    expect(draft?.review_reason).toBe('estimated_quantity')
  })
})

describe('faixa de gramas — gordura separada de molho', () => {
  const apply = (name: string, quantity_g: number) =>
    applyVisionGramsRange({ name, quantity_g, count: null })

  it.each([
    'azeite',
    'óleo de soja',
    'manteiga',
    'margarina',
    'maionese',
  ])('%s 250 g é limitado a 40 g', (name) => {
    expect(apply(name, 250)).toMatchObject({ quantity_g: 40, original_g: 250, adjusted: true })
  })

  it.each([
    ['molho de moqueca', 150],
    ['molho raita (iogurte temperado)', 100],
    ['maionese de batata', 150],
    ['azeite', 10],
  ])('%s %s g passa sem ajuste', (name, grams) => {
    expect(apply(name as string, grams as number)).toMatchObject({
      quantity_g: grams,
      adjusted: false,
    })
  })
})

describe('revisão adversarial de 11/12', () => {
  it.each([
    ['queijo paneer', 'queijo cottage'],
    ['molho raita', 'maionese verde'],
    ['granola', 'aveia em flocos'],
    ['pimentão amarelo cozido', 'pimentão assado no azeite'],
  ])('correção ativa do paciente (%s → %s) não é sobrescrita', async (said, corrected) => {
    const correction = {
      said_name: said,
      corrected_to: corrected,
      custom_kcal_per_100g: null,
      status: 'active',
      confirmed_count: 3,
    }
    const input = [{ food_name: said, quantity_g: 100 }]
    const alone = await calcMealMacros(staging(correction), input, 'BR', 'qa-user', consumed)
    const chooser = vi.fn().mockResolvedValue({ id: null })
    const run = await calcVisionMealWithCatalogueChoice(
      staging(correction),
      input,
      'BR',
      'qa-user',
      consumed,
      chooser,
    )
    expect(run.choices[0]?.decision).toBe('code')
    expect(run.result.items[0]?.kcal).toBe(alone.items[0]?.kcal)
    expect(chooser).not.toHaveBeenCalled()
  })

  it.each([
    'tilápia ou merluza à milanesa',
    'peixe ou frango frito',
    'frango ou peixe empanado',
    'filé de frango ou peixe à milanesa',
  ])('"%s" mantém o cálculo do motor, com o piso de fritura', async (label) => {
    const alone = await engine(label, 200)
    const { item } = await photo(label, 200)
    expect(item?.kcal).toBe(alone?.kcal)
  })

  it.each([
    'cebola crispy',
    'cebola dorê',
    'legumes salteados em azeite',
    'legumes refogados em manteiga',
    'pimentão em conserva em óleo',
    'cebolas recheadas',
    'pimenta calabresa',
    'salsa golf',
    'tempero pronto em pasta',
    'tomate e cebola com azeite',
  ])('"%s" não é rebaixado para densidade de legume', async (label) => {
    expect((await photo(label, 100)).choice?.decision).not.toMatch(/raw_row|vegetable_estimate/)
  })

  it.each([
    'paneer makhani',
    'paneer butter',
    'paneer pakora',
    'paneer frito',
    'paneer e espinafre',
    'frango com raita',
    'barra de granola',
  ])('"%s" não vira o alimento puro', async (label) => {
    expect((await photo(label, 200)).choice?.decision).not.toBe('equivalent')
  })

  it.each([
    'maionese com batata e cenoura',
    'maionese caseira de batata',
    'maionese com legumes',
    'maionese (salada de batata)',
    'manteiga de amendoim',
  ])('"%s" não é cortado para 40 g', (name) => {
    expect(applyVisionGramsRange({ name, quantity_g: 150, count: null })).toMatchObject({
      quantity_g: 150,
      adjusted: false,
    })
  })

  it.each([
    'café com ou sem açúcar',
    'frango com ou sem pele',
  ])('"%s" não é alternativa de alimento', async (label) => {
    expect((await photo(label, 200)).choice?.decision).not.toBe('ambiguous_name')
  })

  it('preparo dito só no fim vale para a primeira alternativa', async () => {
    const { item } = await photo('peixe ou frango grelhado', 200)
    expect(item?.kcal).toBe((await engine('peixe grelhado', 200))?.kcal)
  })
})

describe('feijoada.jpg e feijoada-escura.jpg — TACO primeiro (linha 33, TACO4:540)', () => {
  // Rótulos e gramas exatos do jsonl da rodada 3.
  it.each([
    ['feijoada (feijão preto com carnes e linguiça)', 250, 292.3],
    ['feijoada', 230, 268.9],
  ])('%s %i g → Feijoada da TACO', async (label, grams, kcal) => {
    const { item } = await photo(label, grams)
    expect(item?.matched_taco_id).toBe(33)
    expect(item?.matched_taco_name).toBe('Feijoada')
    expect(item?.kcal).toBeCloseTo(kcal, 0)
  })

  it.each([
    'feijoada completa',
    'feijoada caseira',
    'feijoada tradicional',
    'Feijoada (feijão preto com carnes e linguiça)',
    'feijoada com carnes',
    'feijoada com linguiça e carne seca',
    'feijoada (com linguiça e carne seca)',
    'feijoada (feijão preto, linguiça e carne de porco)',
  ])('descrição do mesmo prato: %s → feijoada', (label) => {
    expect(canonicalVisionFoodName(label).name).toBe('feijoada')
  })

  it.each([
    'feijoada vegana',
    'feijoada de frutos do mar',
    'feijoada com arroz e farofa',
    'feijoada (com arroz, couve e farofa)',
    'feijoada sem carne',
    'feijoada ou feijão preto',
    'carne da feijoada',
    'linguiça da feijoada',
    'feijão preto cozido',
  ])('não é o prato puro: %s fica como está', (label) => {
    expect(canonicalVisionFoodName(label).name).not.toBe('feijoada')
  })

  const hit = (id: number, name: string, kcal: number) => ({
    id,
    name,
    category: null,
    country: 'BR',
    score: 0.4,
    kcal_per_100g: kcal,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
  })

  it('a IA nunca recebe feijão como candidato de uma feijoada', () => {
    const candidates = [
      hit(709, 'Feijão, preto, cozido', 77),
      hit(710, 'Feijão, preto, cru', 324),
      hit(33, 'Feijoada', 117),
      hit(8573, 'Feijoada caseira', 152),
    ]
    expect(eligibleCandidates('feijoada vegana', candidates).map((c) => c.id)).toEqual([33, 8573])
    // Quem pede feijão continua vendo feijão.
    expect(eligibleCandidates('feijão preto cozido', candidates).map((c) => c.id)).toContain(709)
  })

  it('feijoada fora do dicionário: mesmo que a IA peça o feijão, não vale', async () => {
    const label = 'feijoada vegana (feijão preto e legumes)'
    WINDOWS[label] = [
      [709, 'Feijão, preto, cozido', null, 0.34, 77.03, 4.48, 14.01, 0.54],
      [33, 'Feijoada', 'Alimentos preparados', 0.23, 116.93, 8.67, 11.64, 6.48],
    ]
    const run = await calcVisionMealWithCatalogueChoice(
      staging(),
      [{ food_name: label, quantity_g: 250 }],
      'BR',
      undefined,
      consumed,
      async () => ({ id: 709 }),
    )
    delete WINDOWS[label]
    expect(run.choices[0]?.candidates.map((c) => c.id)).not.toContain(709)
    expect(run.result.items[0]?.matched_taco_id).not.toBe(709)
  })

  it('o componente "feijão preto cozido" continua sendo feijão', async () => {
    const { item } = await photo('feijão preto cozido', 120)
    expect(item?.matched_taco_id).not.toBe(33)
  })
})

describe('revisão adversarial da feijoada (11/12)', () => {
  it.each([
    'porção de feijoada (feijão preto com carnes)',
    'prato de feijoada',
    'feijoada (feijão preto com carnes e costelinha)',
    'feijoada (feijão preto com carnes defumadas)',
    'feijoada com toucinho e linguiça',
    'feijoada de feijão preto com carnes',
  ])('%s → feijoada', (label) => {
    expect(canonicalVisionFoodName(label).name).toBe('feijoada')
  })

  it('feijoada de feijão branco é outro prato', () => {
    expect(canonicalVisionFoodName('feijoada de feijão branco').name).not.toBe('feijoada')
  })

  const beans = {
    id: 709,
    name: 'Feijão, preto, cozido',
    category: null,
    country: 'BR',
    score: 0.34,
    kcal_per_100g: 77,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
  }

  it('o filtro vale quando "feijoada" não é a primeira palavra', () => {
    expect(eligibleCandidates('porção grande de feijoada', [beans])).toEqual([])
    // O feijão tirado da feijoada continua sendo feijão.
    expect(eligibleCandidates('feijão preto da feijoada', [beans])).toHaveLength(1)
  })

  it.each([
    'feijão preto ou feijoada',
    'feijoada (feijão preto com carnes e linguiça) ou feijão preto',
    'feijoada (feijão preto com carnes ou linguiça)',
  ])('"%s": valor provisório pela feijoada, nunca por feijão ou carne', async (label) => {
    const { item, choice } = await photo(label, 250)
    expect(choice?.decision).toBe('ambiguous_name')
    expect(item?.matched_taco_id).toBe(33)
    expect(item?.kcal).toBeCloseTo(292.3, 0)
  })
})
