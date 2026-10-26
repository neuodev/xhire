/** remotion.config.ts imports YAML files as their text: theme.ts parses shared/tokens.yaml. */
declare module "*.yaml" {
	const text: string;
	export default text;
}
