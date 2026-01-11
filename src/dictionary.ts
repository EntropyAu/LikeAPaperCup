import type { TrieNode } from './types';

export class Dictionary {
  private root: TrieNode;
  private loaded: boolean = false;

  constructor() {
    this.root = this.createNode();
  }

  private createNode(): TrieNode {
    return {
      children: new Map(),
      isWord: false
    };
  }

  async load(url: string): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to load dictionary: ${response.statusText}`);
      }
      const text = await response.text();
      const words = text.split(/\r?\n/).filter(word => word.trim().length > 0);

      for (const word of words) {
        this.addWord(word.toUpperCase().trim());
      }

      this.loaded = true;
      console.log(`Dictionary loaded with ${words.length} words`);
    } catch (error) {
      console.error('Error loading dictionary:', error);
      throw error;
    }
  }

  private addWord(word: string): void {
    let node = this.root;
    for (const char of word) {
      if (!node.children.has(char)) {
        node.children.set(char, this.createNode());
      }
      node = node.children.get(char)!;
    }
    node.isWord = true;
  }

  isWord(word: string): boolean {
    const node = this.getNode(word.toUpperCase());
    return node !== null && node.isWord;
  }

  isPrefix(prefix: string): boolean {
    return this.getNode(prefix.toUpperCase()) !== null;
  }

  private getNode(str: string): TrieNode | null {
    let node = this.root;
    for (const char of str) {
      if (!node.children.has(char)) {
        return null;
      }
      node = node.children.get(char)!;
    }
    return node;
  }

  // Get the node at a given prefix for traversal
  getNodeAt(prefix: string): TrieNode | null {
    return this.getNode(prefix.toUpperCase());
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  // Get all valid letters that can follow a prefix
  getValidNextLetters(prefix: string): Set<string> {
    const node = this.getNode(prefix.toUpperCase());
    if (!node) {
      return new Set();
    }
    return new Set(node.children.keys());
  }

  // Get the root node for trie traversal (used by Appel-Jacobson)
  getRoot(): TrieNode {
    return this.root;
  }
}

// Singleton instance
let dictionaryInstance: Dictionary | null = null;

export function getDictionary(): Dictionary {
  if (!dictionaryInstance) {
    dictionaryInstance = new Dictionary();
  }
  return dictionaryInstance;
}
