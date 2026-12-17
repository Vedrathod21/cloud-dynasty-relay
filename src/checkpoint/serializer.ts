/**
 * Deterministic serializer for workload state.
 */

export class StateSerializer {
  serialize(state: Record<string, any>): string {
    // Sort keys recursively for deterministic serialization and hashing
    const sortedStringify = (obj: any): string => {
      if (obj === null || typeof obj !== 'object') {
        return JSON.stringify(obj);
      }
      if (Array.isArray(obj)) {
        return '[' + obj.map(sortedStringify).join(',') + ']';
      }
      const keys = Object.keys(obj).sort();
      const entries = keys.map((k) => `${JSON.stringify(k)}:${sortedStringify(obj[k])}`);
      return '{' + entries.join(',') + '}';
    };

    return sortedStringify(state);
  }

  deserialize(data: string): Record<string, any> {
    return JSON.parse(data);
  }
}
