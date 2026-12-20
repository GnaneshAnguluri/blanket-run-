import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type {
  NormalizedWeather,
  ShelterWeatherRecord,
  WeatherConfig,
} from "../../../packages/weather-types.ts";
import type { WeatherStore } from "./persistence.ts";

const WEATHER_SK_PREFIX = "weather#";
const CONFIG_SK = "wcfg";
const CACHE_PK = "wcache";

function assertKeyPart(value: string, label: string): void {
  if (!value || typeof value !== "string") {
    throw new Error(`Invalid ${label}`);
  }
}

export class DynamoWeatherStore implements WeatherStore {
  constructor(
    private readonly ddb: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {
    assertKeyPart(tableName, "tableName");
  }

  async getShelterWeather(
    scope: string,
    siteId: string,
  ): Promise<ShelterWeatherRecord | undefined> {
    assertKeyPart(scope, "scope");
    assertKeyPart(siteId, "siteId");
    const result = await this.ddb.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: scope, sk: WEATHER_SK_PREFIX + siteId },
        ConsistentRead: true,
      }),
    );
    return result.Item?.data as ShelterWeatherRecord | undefined;
  }

  async listOrgWeather(scope: string): Promise<ShelterWeatherRecord[]> {
    assertKeyPart(scope, "scope");
    const records: ShelterWeatherRecord[] = [];
    let cursor: Record<string, unknown> | undefined;

    do {
      const result = await this.ddb.send(
        new QueryCommand({
          TableName: this.tableName,
          ConsistentRead: true,
          KeyConditionExpression: "pk = :p AND begins_with(sk, :s)",
          ExpressionAttributeValues: {
            ":p": scope,
            ":s": WEATHER_SK_PREFIX,
          },
          ExclusiveStartKey: cursor,
        }),
      );
      for (const item of result.Items ?? []) {
        if (item.data) {
          records.push(item.data as ShelterWeatherRecord);
        }
      }
      cursor = result.LastEvaluatedKey;
    } while (cursor);

    return records;
  }

  async putShelterWeather(record: ShelterWeatherRecord): Promise<void> {
    assertKeyPart(record.scope, "record.scope");
    assertKeyPart(record.siteId, "record.siteId");
    await this.ddb.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: record.scope,
          sk: WEATHER_SK_PREFIX + record.siteId,
          field: "weather",
          data: record,
        },
      }),
    );
  }

  async getGridCache(gridKey: string): Promise<NormalizedWeather | undefined> {
    assertKeyPart(gridKey, "gridKey");
    const result = await this.ddb.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: CACHE_PK, sk: gridKey },
        ConsistentRead: true,
      }),
    );
    const item = result.Item;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!item || !item.data || typeof item.ttl !== "number" || item.ttl <= nowSec) {
      return undefined;
    }
    return item.data as NormalizedWeather;
  }

  async putGridCache(
    gridKey: string,
    weather: NormalizedWeather,
    ttlSeconds: number,
  ): Promise<void> {
    assertKeyPart(gridKey, "gridKey");
    const offset = Number.isFinite(ttlSeconds) ? Math.floor(ttlSeconds) : 3600;
    const expiresAt = Math.floor(Date.now() / 1000) + offset;
    await this.ddb.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: CACHE_PK,
          sk: gridKey,
          data: weather,
          ttl: expiresAt,
        },
      }),
    );
  }

  async getWeatherConfig(scope: string): Promise<WeatherConfig | undefined> {
    assertKeyPart(scope, "scope");
    const result = await this.ddb.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pk: scope, sk: CONFIG_SK },
        ConsistentRead: true,
      }),
    );
    return result.Item?.data as WeatherConfig | undefined;
  }

  async putWeatherConfig(scope: string, config: WeatherConfig): Promise<void> {
    assertKeyPart(scope, "scope");
    await this.ddb.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          pk: scope,
          sk: CONFIG_SK,
          data: config,
        },
      }),
    );
  }
}
